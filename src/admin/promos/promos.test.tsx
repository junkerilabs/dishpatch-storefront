import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { PromoEditor } from "./promo-editor";
import { PromosScreen } from "./promos-screen";

const address = { search: "" };
const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/promos",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace }),
}));
let roles = ["OWNER"];
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "p", roles, managedLocationIds: ["loc"] },
  }),
}));

type Code = Record<string, unknown> & { id: string; version: number };
let codes: Code[];
let calls: { what: string; body?: unknown; ifMatch?: string | null }[];
let refuse: { status: number; code: string } | undefined;
let usesTotal: number;

beforeEach(() => {
  roles = ["OWNER"];
  address.search = "";
  push.mockClear();
  replace.mockClear();
  calls = [];
  refuse = undefined;
  usesTotal = 3;
  codes = [
    {
      id: "k1",
      code: "WELCOME10",
      type: "PERCENTAGE",
      percentOff: "10.00",
      firstOrderOnly: true,
      validFrom: "2026-01-01T06:00:00Z",
      usesCount: 96,
      version: 4,
    },
    {
      id: "k2",
      code: "MOMO5",
      type: "SPEND_X_GET_Y",
      amountOff: "5.00",
      minimumSpend: "30.00",
      validFrom: "2026-01-01T06:00:00Z",
      validUntil: "2099-01-01T05:59:00Z",
      maxUses: 200,
      usesCount: 41,
      locationIds: ["loc"],
      version: 1,
    },
    {
      id: "k3",
      code: "DASHAIN15",
      type: "PERCENTAGE",
      percentOff: "15.00",
      validFrom: "2025-10-01T05:00:00Z",
      validUntil: "2025-10-25T04:00:00Z",
      usesCount: 188,
      archivedAt: "2025-11-01T05:00:00Z",
      version: 2,
    },
  ];
  const note = async (what: string, request: Request) => {
    calls.push({
      what,
      body: await request
        .clone()
        .json()
        .catch(() => undefined),
      ifMatch: request.headers.get("If-Match"),
    });
    return calls.at(-1)?.body as Record<string, unknown>;
  };
  const find = (id: unknown) => codes.find((code) => code.id === id);
  const turn = (what: string, archivedAt: string | undefined) =>
    http.post(`*/api/v1/coupons/:id/${what}`, async ({ request, params }) => {
      await note(`${what} ${params.id}`, request);
      const code = find(params.id);
      if (!code) return HttpResponse.json({}, { status: 404 });
      if (request.headers.get("If-Match") !== `"${code.version}"`)
        return HttpResponse.json(
          { code: "PRECONDITION_FAILED" },
          { status: 412 },
        );
      code.archivedAt = archivedAt;
      code.version += 1;
      return HttpResponse.json(code);
    });
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [
          { id: "loc", name: "Downtown", timeZone: "America/Chicago" },
          { id: "loc2", name: "Riverside", timeZone: "America/Chicago" },
        ],
      }),
    ),
    http.get("*/api/v1/locations/loc", () =>
      HttpResponse.json({ id: "loc", name: "Downtown", currency: "USD" }),
    ),
    http.get("*/api/v1/menu/categories", ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.get("locationId")
          ? []
          : [{ id: "c1", name: "Mains", version: 1 }],
      ),
    ),
    http.get("*/api/v1/menu/items", () =>
      HttpResponse.json([
        { id: "i1", categoryId: "c1", name: "Chicken momo", version: 1 },
        { id: "i2", categoryId: "c1", name: "Sel roti", version: 1 },
      ]),
    ),
    http.get("*/api/v1/admin/automatic-emails", () =>
      HttpResponse.json({ readers: 3, guestEmailsOff: false, emails: [] }),
    ),
    http.get("*/api/v1/coupons", ({ request }) => {
      const archived =
        new URL(request.url).searchParams.get("archived") === "true";
      const content = codes.filter(
        (code) => Boolean(code.archivedAt) === archived,
      );
      return HttpResponse.json({
        content,
        page: {
          number: 0,
          size: 20,
          totalElements: content.length,
          totalPages: 1,
        },
      });
    }),
    http.get("*/api/v1/coupons/:id/stats", ({ params }) =>
      HttpResponse.json({
        held: 1,
        used: params.id === "k1" ? usesTotal : 0,
        released: 2,
        discounts:
          params.id === "k1" ? [{ amount: 118.4, currency: "USD" }] : [],
      }),
    ),
    http.get("*/api/v1/coupons/:id/uses/export", ({ request }) => {
      void note("export", request);
      return new HttpResponse("usedAt,orderId\n2026-12-01,o1\n", {
        headers: { "Content-Type": "text/csv" },
      });
    }),
    http.get("*/api/v1/coupons/:id/uses", ({ request }) => {
      const cursor = new URL(request.url).searchParams.get("cursor");
      return HttpResponse.json(
        cursor
          ? {
              content: [
                {
                  orderId: "o3",
                  status: "RELEASED",
                  discount: { amount: 2, currency: "USD" },
                  usedAt: "2026-11-01T18:00:00Z",
                },
              ],
            }
          : {
              content: [
                {
                  orderId: "o1",
                  customerId: "g1",
                  status: "USED",
                  discount: { amount: 3.5, currency: "USD" },
                  usedAt: "2026-12-01T18:00:00Z",
                },
                {
                  orderId: "o2",
                  status: "RESERVED",
                  discount: { amount: 1, currency: "USD" },
                  usedAt: "2026-11-30T18:00:00Z",
                },
              ],
              next: "older",
            },
      );
    }),
    http.get("*/api/v1/coupons/:id", ({ params }) => {
      const code = find(params.id);
      return code
        ? HttpResponse.json(code)
        : HttpResponse.json({}, { status: 404 });
    }),
    http.post("*/api/v1/coupons", async ({ request }) => {
      const body = await note("create", request);
      if (refuse)
        return HttpResponse.json(
          { code: refuse.code },
          { status: refuse.status },
        );
      const code = { ...body, id: "new", usesCount: 0, version: 0 };
      codes.push(code);
      return HttpResponse.json(code, { status: 201 });
    }),
    http.put("*/api/v1/coupons/:id", async ({ request, params }) => {
      const body = await note(`update ${params.id}`, request);
      const code = find(params.id);
      if (!code) return HttpResponse.json({}, { status: 404 });
      if (request.headers.get("If-Match") !== `"${code.version}"`)
        return HttpResponse.json(
          { code: "PRECONDITION_FAILED" },
          { status: 412 },
        );
      Object.assign(code, body, { version: code.version + 1 });
      return HttpResponse.json(code);
    }),
    turn("archive", "2026-12-01T00:00:00Z"),
    turn("restore", undefined),
  );
});

const show = (ui: React.ReactNode) => render(<Providers>{ui}</Providers>);
const sentenceText = () => screen.getByTestId("promo-sentence").textContent;

it("lists the codes with what guests get and the server's numbers", async () => {
  show(<PromosScreen />);
  const table = await screen.findByRole("table", { name: "Promo codes" });
  const welcome = (
    await within(table).findByRole("link", { name: "WELCOME10" })
  ).closest("tr") as HTMLElement;
  expect(within(welcome).getByText("10% off the order")).toBeVisible();
  expect(within(welcome).getByText("First order only")).toBeVisible();
  expect(within(welcome).getByText("96")).toBeVisible();
  expect(await within(welcome).findByText("$118.40")).toBeVisible();
  expect(within(welcome).getByText("No end date")).toBeVisible();

  const momo = within(table)
    .getByRole("link", { name: "MOMO5" })
    .closest("tr") as HTMLElement;
  expect(
    within(momo).getByText("$5.00 off when the order comes to $30.00 or more"),
  ).toBeVisible();
  expect(
    within(momo).getByText("At Downtown only · 200 uses in all"),
  ).toBeVisible();
  expect(within(momo).getByText("41 of 200")).toBeVisible();
  expect(within(momo).getByText("Dec 31, 2098")).toBeVisible();
  expect(await within(momo).findByText("None yet")).toBeVisible();
  // The switched-off code is not among them.
  expect(within(table).queryByRole("link", { name: "DASHAIN15" })).toBeNull();
  expect(screen.getByRole("link", { name: "New promo code" })).toHaveAttribute(
    "href",
    "/admin/promos/codes/new",
  );
});

it("switches a code off by archiving it, with its version", async () => {
  const user = userEvent.setup();
  show(<PromosScreen />);
  const off = await screen.findByRole("switch", {
    name: "WELCOME10 is on. Switching it off archives it",
  });
  expect(off).toBeChecked();
  expect(
    screen.getByText(/Switching a code off archives it: no order can use it/),
  ).toBeVisible();
  await user.click(off);
  await waitFor(() =>
    expect(calls).toContainEqual(
      expect.objectContaining({ what: "archive k1", ifMatch: '"4"' }),
    ),
  );
  await waitFor(() =>
    expect(screen.queryByRole("link", { name: "WELCOME10" })).toBeNull(),
  );
  expect(
    screen.getByText(/WELCOME10 is switched off\. No order can use it/),
  ).toBeInTheDocument();
});

it("brings a switched-off code back", async () => {
  const user = userEvent.setup();
  address.search = "view=off";
  show(<PromosScreen />);
  const table = await screen.findByRole("table", {
    name: "Switched-off promo codes",
  });
  const row = (
    await within(table).findByRole("link", { name: "DASHAIN15" })
  ).closest("tr") as HTMLElement;
  expect(within(row).getByText("Ended Oct 24, 2025")).toBeVisible();
  const on = within(row).getByRole("switch", {
    name: "DASHAIN15 is off. Switch it on to bring it back",
  });
  expect(on).not.toBeChecked();
  await user.click(on);
  await waitFor(() =>
    expect(calls).toContainEqual(
      expect.objectContaining({ what: "restore k3", ifMatch: '"2"' }),
    ),
  );
  expect(
    await screen.findByText("No code is switched off."),
  ).toBeInTheDocument();
});

it("changes the view through the address", async () => {
  const user = userEvent.setup();
  show(<PromosScreen />);
  await screen.findByRole("link", { name: "WELCOME10" });
  await user.click(screen.getByRole("button", { name: "Switched off" }));
  expect(push).toHaveBeenCalledWith("/admin/promos?view=off");
});

it("tells a manager that codes are an owner's", async () => {
  roles = ["MANAGER"];
  show(<PromosScreen />);
  expect(
    await screen.findByText("Promo codes are an owner’s to set up"),
  ).toBeVisible();
  expect(screen.queryByRole("link", { name: "New promo code" })).toBeNull();
  expect(screen.queryByRole("table")).toBeNull();
});

it("makes a percent code: only its fields, one sentence, then saved", async () => {
  const user = userEvent.setup();
  show(<PromoEditor />);
  await screen.findByRole("heading", { name: "New promo code" });
  expect(screen.getByLabelText("Percent to take off")).toBeVisible();
  expect(screen.getByLabelText("Most it takes off")).toBeVisible();
  expect(screen.queryByLabelText("Amount to take off")).toBeNull();
  expect(screen.queryByLabelText("Spend that earns it")).toBeNull();
  expect(screen.queryByLabelText("Item that is free")).toBeNull();
  expect(
    (
      await screen.findAllByText(
        /Times are on Downtown’s clock \(America\/Chicago\)/,
      )
    ).length,
  ).toBeGreaterThan(0);

  // Nothing is sent while the form is not right.
  await user.click(screen.getByRole("button", { name: "Save code" }));
  expect(screen.getByText("Give the code guests will type.")).toBeVisible();
  expect(calls).toEqual([]);

  await user.type(screen.getByLabelText("Code"), "winter20");
  await user.type(screen.getByLabelText("Percent to take off"), "20");
  await user.type(screen.getByLabelText("Most it takes off"), "8");
  await user.type(screen.getByLabelText("Smallest order"), "25");
  await user.type(screen.getByLabelText("Uses per guest"), "1");
  expect(
    screen.getByText(/Guests have to sign in to use a code with this limit/),
  ).toBeVisible();
  await user.type(screen.getByLabelText("Ends on"), "2099-12-31");
  await user.click(screen.getByRole("checkbox", { name: "Riverside" }));
  expect(sentenceText()).toMatch(
    /^Guests who type WINTER20 get 20% off the order, up to \$8\.00\. Orders of \$25\.00 or more\. At Riverside only\. Once per guest\. From .+ until Dec 31, 2099, 11:59 PM\.$/,
  );

  await user.click(screen.getByRole("button", { name: "Save code" }));
  // It goes to the code's own page, where its uses are.
  await waitFor(() =>
    expect(replace).toHaveBeenCalledWith("/admin/promos/codes/new?saved=1"),
  );
  // This page is left empty for the next new code.
  expect(screen.getByLabelText("Code")).toHaveValue("");
  expect(calls[0]).toMatchObject({
    what: "create",
    body: {
      code: "WINTER20",
      type: "PERCENTAGE",
      percentOff: "20",
      maximumDiscount: "8.00",
      minimumOrder: "25.00",
      maxUsesPerCustomer: 1,
      validUntil: "2100-01-01T05:59:00.000Z",
      locationIds: ["loc2"],
    },
  });
  expect(calls[0]?.body).not.toHaveProperty("amountOff");
});

it("makes an amount-off code", async () => {
  const user = userEvent.setup();
  show(<PromoEditor />);
  await screen.findByRole("heading", { name: "New promo code" });
  await user.click(screen.getByRole("radio", { name: "Amount off" }));
  expect(screen.getByLabelText("Amount to take off")).toBeVisible();
  expect(screen.queryByLabelText("Percent to take off")).toBeNull();
  expect(screen.queryByLabelText("Most it takes off")).toBeNull();
  await user.type(screen.getByLabelText("Code"), "five");
  await user.type(screen.getByLabelText("Amount to take off"), "5");
  expect(sentenceText()).toMatch(/get \$5\.00 off the order\./);
  await user.click(screen.getByRole("button", { name: "Save code" }));
  await waitFor(() =>
    expect(calls[0]).toMatchObject({
      what: "create",
      body: { code: "FIVE", type: "FIXED_AMOUNT", amountOff: "5.00" },
    }),
  );
});

it("makes a spend-and-save code on one category", async () => {
  const user = userEvent.setup();
  show(<PromoEditor />);
  await screen.findByRole("heading", { name: "New promo code" });
  await user.click(screen.getByRole("radio", { name: "Spend and save" }));
  await user.type(screen.getByLabelText("Code"), "big");
  await user.type(screen.getByLabelText("Amount to take off"), "40");
  await user.type(screen.getByLabelText("Spend that earns it"), "30");
  await user.click(screen.getByRole("button", { name: "Save code" }));
  expect(
    screen.getByText("The amount off cannot be more than the spend."),
  ).toBeVisible();
  await user.clear(screen.getByLabelText("Amount to take off"));
  await user.type(screen.getByLabelText("Amount to take off"), "4");
  await user.click(
    screen.getByText("Only on these categories and items", { exact: false }),
  );
  await user.click(
    await screen.findByRole("checkbox", { name: "Everything in Mains" }),
  );
  expect(sentenceText()).toMatch(
    /get \$4\.00 off when everything in Mains come to \$30\.00 or more\./,
  );
  await user.click(screen.getByRole("button", { name: "Save code" }));
  await waitFor(() =>
    expect(calls[0]).toMatchObject({
      body: {
        type: "SPEND_X_GET_Y",
        amountOff: "4.00",
        minimumSpend: "30.00",
        categoryIds: ["c1"],
      },
    }),
  );
});

it("makes a free-item code from the menu", async () => {
  const user = userEvent.setup();
  show(<PromoEditor />);
  await screen.findByRole("heading", { name: "New promo code" });
  await user.click(screen.getByRole("radio", { name: "Free item" }));
  await user.type(screen.getByLabelText("Code"), "roti");
  await user.click(screen.getByRole("button", { name: "Save code" }));
  expect(screen.getByText("Choose the item that is free.")).toBeVisible();
  await screen.findByRole("option", { name: "Sel roti" });
  await user.selectOptions(
    screen.getByLabelText("Item that is free"),
    "Sel roti",
  );
  expect(sentenceText()).toMatch(
    /get a free Sel roti when it is in the order\./,
  );
  await user.click(screen.getByRole("button", { name: "Save code" }));
  await waitFor(() =>
    expect(calls[0]).toMatchObject({
      body: { type: "FREE_ITEM", freeItemId: "i2" },
    }),
  );
});

it("says when another code has the name", async () => {
  const user = userEvent.setup();
  refuse = { status: 409, code: "COUPON_CODE_TAKEN" };
  show(<PromoEditor />);
  await screen.findByRole("heading", { name: "New promo code" });
  await user.type(screen.getByLabelText("Code"), "welcome10");
  await user.type(screen.getByLabelText("Percent to take off"), "10");
  await user.click(screen.getByRole("button", { name: "Save code" }));
  expect(
    await screen.findByText(/Another code already has this name/),
  ).toBeVisible();
  // What was typed is still there.
  expect(screen.getByLabelText("Code")).toHaveValue("WELCOME10");
});

it("changes a saved code with its version, and keeps what was typed on a conflict", async () => {
  const user = userEvent.setup();
  show(<PromoEditor codeId="k1" />);
  await screen.findByRole("heading", { name: "WELCOME10" });
  const percent = screen.getByLabelText("Percent to take off");
  expect(percent).toHaveValue("10.00");
  expect(screen.getByLabelText("Starts on")).toHaveValue("2026-01-01");
  expect(
    screen.getByRole("checkbox", { name: "First order only" }),
  ).toBeChecked();

  // Someone else saved it meanwhile.
  (codes[0] as Code).version = 5;
  await user.clear(percent);
  await user.type(percent, "12");
  await user.click(screen.getByRole("button", { name: "Save code" }));
  expect(await screen.findByText("Someone else changed this")).toBeVisible();
  expect(calls[0]).toMatchObject({ what: "update k1", ifMatch: '"4"' });
  await user.click(
    screen.getByRole("button", { name: "Load the newer version" }),
  );
  await waitFor(() =>
    expect(screen.queryByText("Someone else changed this")).toBeNull(),
  );
  expect(percent).toHaveValue("12");
  await user.click(screen.getByRole("button", { name: "Save code" }));
  expect(
    await screen.findByText("Saved. Orders from now on follow the new terms."),
  ).toBeVisible();
  expect(calls.at(-1)).toMatchObject({
    what: "update k1",
    ifMatch: '"5"',
    body: { percentOff: "12", firstOrderOnly: true },
  });
});

it("shows a code's uses from the server, older ones on request", async () => {
  const user = userEvent.setup();
  show(<PromoEditor codeId="k1" />);
  const uses = await screen.findByRole("region", { name: "Uses" });
  expect(await within(uses).findByText("$118.40")).toBeVisible();
  expect(within(uses).getByText("Paid orders")).toBeVisible();
  const table = within(uses).getByRole("table", { name: "Uses of WELCOME10" });
  expect(await within(table).findByText("$3.50")).toBeVisible();
  expect(within(table).getByText("Signed in")).toBeVisible();
  expect(within(table).getByText("Without an account")).toBeVisible();
  expect(within(table).getByText("Waiting for payment")).toBeVisible();
  expect(
    within(table).getAllByRole("link", { name: "Open the order" })[0],
  ).toHaveAttribute("href", "/admin/orders/o1");
  await user.click(
    within(uses).getByRole("button", { name: "Show older uses" }),
  );
  expect(await within(table).findByText("Given back")).toBeVisible();
  await waitFor(() =>
    expect(
      within(uses).queryByRole("button", { name: "Show older uses" }),
    ).toBeNull(),
  );
});

it("exports the uses, and says when the file stops at 10,000", async () => {
  const user = userEvent.setup();
  usesTotal = 12_000;
  URL.createObjectURL = vi.fn(() => "blob:uses");
  URL.revokeObjectURL = vi.fn();
  const clicked = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  show(<PromoEditor codeId="k1" />);
  const uses = await screen.findByRole("region", { name: "Uses" });
  expect(
    await within(uses).findByText(
      "The file stops at 10,000 uses: it has the newest 10,000 of this code’s 12,003.",
    ),
  ).toBeVisible();
  await user.click(
    within(uses).getByRole("button", { name: "Export uses (CSV)" }),
  );
  await waitFor(() => expect(clicked).toHaveBeenCalled());
  expect(calls).toContainEqual(expect.objectContaining({ what: "export" }));
  const link = clicked.mock.instances[0] as unknown as HTMLAnchorElement;
  expect(link.download).toBe("welcome10-uses.csv");
  clicked.mockRestore();
});

it("does not offer the form to a manager", async () => {
  roles = ["MANAGER"];
  show(<PromoEditor codeId="k1" />);
  expect(
    await screen.findByText("Promo codes are an owner’s to set up"),
  ).toBeVisible();
  expect(screen.queryByLabelText("Code")).toBeNull();
});

it("says a new code was saved on its own page", async () => {
  address.search = "saved=1";
  show(<PromoEditor codeId="k2" />);
  await screen.findByRole("heading", { name: "MOMO5" });
  expect(
    screen.getByText("Saved. Guests can use the code at checkout now."),
  ).toBeVisible();
});

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { DiscountEditor } from "./discount-editor";
import { PromosScreen } from "./promos-screen";

const push = vi.fn();
const replace = vi.fn();
let search = "";
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/promos",
  useSearchParams: () => new URLSearchParams(search),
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

let sent: { what: string; body: unknown; ifMatch: string | null }[];
let refuse: { status: number; code: string } | undefined;
const bogo = {
  id: "d1",
  name: "Momo for two",
  type: "BUY_X_GET_Y",
  percentOff: "100.00",
  buyQuantity: 1,
  getQuantity: 1,
  itemIds: ["i1"],
  onWebsite: true,
  onTill: false,
  daysOfWeek: ["MONDAY"],
  startsAt: "16:00:00",
  endsAt: "18:00:00",
  version: 3,
};

beforeEach(() => {
  roles = ["OWNER"];
  search = "";
  sent = [];
  refuse = undefined;
  push.mockClear();
  replace.mockClear();
  const keep = async (request: Request) => {
    sent.push({
      what: `${request.method} ${new URL(request.url).pathname}`,
      body: await request.json().catch(() => undefined),
      ifMatch: request.headers.get("If-Match"),
    });
    return refuse
      ? HttpResponse.json({ code: refuse.code }, { status: refuse.status })
      : HttpResponse.json({ ...bogo, version: 4 });
  };
  const none = () =>
    HttpResponse.json({ content: [], page: { totalPages: 1 } });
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
    http.get("*/api/v1/loyalty/settings", () =>
      HttpResponse.json({}, { status: 404 }),
    ),
    http.get("*/api/v1/coupons", none),
    http.get("*/api/v1/automatic-discounts", ({ request }) =>
      new URL(request.url).searchParams.get("archived") === "true"
        ? none()
        : HttpResponse.json({ content: [bogo], page: { totalPages: 1 } }),
    ),
    http.get("*/api/v1/automatic-discounts/d1", () => HttpResponse.json(bogo)),
    http.post("*/api/v1/automatic-discounts", ({ request }) => keep(request)),
    http.put("*/api/v1/automatic-discounts/d1", ({ request }) => keep(request)),
    http.post("*/api/v1/automatic-discounts/d1/archive", ({ request }) =>
      keep(request),
    ),
  );
});

const show = (ui: React.ReactNode) => render(<Providers>{ui}</Providers>);

it("lists the discounts in plain words and switches one off", async () => {
  show(<PromosScreen />);
  const card = await screen.findByRole("region", {
    name: "Automatic discounts",
  });
  expect(
    await within(card).findByText("Buy 1 of Chicken momo, get 1 free"),
  ).toBeVisible();
  expect(within(card).getByText("Website only")).toBeVisible();
  expect(within(card).getByText("Mon, 4:00 PM to 6:00 PM")).toBeVisible();

  await userEvent.click(
    within(card).getByRole("switch", { name: "Momo for two" }),
  );
  await waitFor(() =>
    expect(sent).toEqual([
      {
        what: "POST /api/v1/automatic-discounts/d1/archive",
        body: undefined,
        ifMatch: '"3"',
      },
    ]),
  );
  await userEvent.click(within(card).getByRole("button", { name: "Off" }));
  expect(push).toHaveBeenCalledWith("/admin/promos?discounts=off");
});

it("shows managers no discounts", async () => {
  roles = ["MANAGER"];
  show(<PromosScreen />);
  await screen.findByText(/Promo codes are an owner/);
  expect(
    screen.queryByRole("region", { name: "Automatic discounts" }),
  ).toBeNull();
});

it("makes a buy one, get one", async () => {
  const user = userEvent.setup();
  show(<DiscountEditor />);
  await user.click(await screen.findByLabelText("Buy one, get one"));
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByText("Enter a name.")).toBeVisible();
  expect(
    screen.getByText("Choose at least one item or category."),
  ).toBeVisible();

  await user.type(screen.getByLabelText("Name"), "Momo for two");
  expect(screen.queryByText("Enter a name.")).toBeNull();
  await user.type(screen.getByLabelText("Search the menu"), "momo");
  expect(screen.queryByLabelText("Sel roti")).toBeNull();
  await user.click(screen.getByLabelText("Chicken momo"));
  await user.click(screen.getByLabelText("Sun"));
  await user.click(screen.getByLabelText("Set hours"));
  await user.type(screen.getByLabelText("From"), "22:00");
  await user.type(screen.getByLabelText("To"), "02:00");
  await user.click(screen.getByLabelText("Riverside"));
  expect(screen.getByTestId("discount-summary")).toHaveTextContent(
    "Buy 1 of Chicken momo, get 1 freeMon to Sat, 10:00 PM to 2:00 AMAt Riverside",
  );
  await user.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(replace).toHaveBeenCalledWith("/admin/promos"));
  expect(sent[0]?.body).toEqual({
    name: "Momo for two",
    type: "BUY_X_GET_Y",
    percentOff: "100",
    buyQuantity: 1,
    getQuantity: 1,
    itemIds: ["i1"],
    categoryIds: [],
    daysOfWeek: [
      "MONDAY",
      "TUESDAY",
      "WEDNESDAY",
      "THURSDAY",
      "FRIDAY",
      "SATURDAY",
    ],
    startsAt: "22:00",
    endsAt: "02:00",
    onWebsite: true,
    onTill: true,
    locationIds: ["loc2"],
  });
});

it("a whole category takes the place of its items", async () => {
  const user = userEvent.setup();
  show(<DiscountEditor />);
  await user.type(await screen.findByLabelText("Name"), "Lunch");
  await user.type(
    screen.getByLabelText("Percent off", { selector: "input[type=text]" }),
    "20",
  );
  await user.click(screen.getByLabelText("Chosen items"));
  await user.click(await screen.findByLabelText("Sel roti"));
  await user.click(screen.getByLabelText("All Mains"));
  expect(screen.getByLabelText("Sel roti")).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({
    percentOff: "20",
    itemIds: [],
    categoryIds: ["c1"],
  });
});

it("edits a saved one and says what was refused", async () => {
  const user = userEvent.setup();
  show(<DiscountEditor discountId="d1" />);
  const name = await screen.findByLabelText("Name");
  await waitFor(() => expect(name).toHaveValue("Momo for two"));
  await user.clear(name);
  await user.type(name, "Momo Monday");
  refuse = { status: 422, code: "DISCOUNT_TARGET_NOT_FOUND" };
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText(/was deleted/)).toBeVisible();
  refuse = undefined;
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Saved.")).toBeVisible();
  expect(sent[1]).toMatchObject({
    what: "PUT /api/v1/automatic-discounts/d1",
    ifMatch: '"3"',
    body: { name: "Momo Monday", daysOfWeek: ["MONDAY"], startsAt: "16:00" },
  });
});

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AutomaticEmailResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { AutomatedCampaigns } from "./automated-campaigns";
import { CampaignEditor } from "./campaign-editor";
import {
  automatedCampaigns,
  campaignProblem,
  checkForm,
  formOf,
  offerLine,
  salesLine,
} from "./campaign-rules";

const address = { search: "" };
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/promos",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push }),
}));
let roles = ["OWNER"];
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "p", roles, managedLocationIds: ["loc"] },
  }),
}));

const missed: AutomaticEmailResponse = {
  kind: "WIN_BACK",
  enabled: false,
  subject: "We miss you",
  message: "Come back soon.",
  offer: "PERCENT_OFF",
  percentOff: "15.00",
  validDays: 14,
  afterCount: 30,
  remind: false,
  includePast: false,
  sent: 12,
  codesUsed: 3,
  sales: [{ amount: "96.00", currency: "USD" }],
  version: 2,
};
const birthday: AutomaticEmailResponse = {
  ...missed,
  kind: "BIRTHDAY",
  offer: "FREE_DISH",
  percentOff: undefined,
  afterCount: 7,
  sent: 0,
  codesUsed: 0,
  sales: [],
  version: 0,
};
let emails: AutomaticEmailResponse[];
let readers: number;
let guestEmailsOff: boolean;
let sent: { what: string; body: unknown; ifMatch: string | null }[];
let refuse: { status: number; code: string } | undefined;

beforeEach(() => {
  roles = ["OWNER"];
  address.search = "";
  push.mockClear();
  emails = [{ ...missed }, { ...birthday }];
  readers = 5;
  guestEmailsOff = false;
  sent = [];
  refuse = undefined;
  const path = "*/api/v1/admin/automatic-emails";
  const note = async (what: string, request: Request) => {
    const body = await request.json();
    sent.push({ what, body, ifMatch: request.headers.get("If-Match") });
    return body as AutomaticEmailResponse;
  };
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [{ id: "loc", name: "Downtown", timeZone: "America/Chicago" }],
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
      HttpResponse.json([{ id: "i1", name: "Gulab Jamun", version: 1 }]),
    ),
    http.get(path, () =>
      HttpResponse.json({ readers, guestEmailsOff, emails }),
    ),
    http.put(`${path}/:kind`, async ({ request, params }) => {
      const body = await note(`save ${params.kind}`, request);
      if (refuse) return HttpResponse.json(refuse, { status: refuse.status });
      emails = emails.map((one) =>
        one.kind === params.kind
          ? { ...one, ...body, version: (one.version ?? 0) + 1 }
          : one,
      );
      return HttpResponse.json(emails.find((one) => one.kind === params.kind));
    }),
    http.post(`${path}/:kind/preview`, async ({ request, params }) => {
      const body = await note(`preview ${params.kind}`, request);
      return HttpResponse.json({
        from: "Momo House",
        subject: body.subject,
        html: `<p>${body.message}</p>`,
        text: body.message,
      });
    }),
    http.post(`${path}/:kind/test-emails`, async ({ request, params }) => {
      await note(`test ${params.kind}`, request);
      return HttpResponse.json({ sentTo: "owner@example.test" });
    }),
  );
});

const list = () =>
  render(
    <Providers>
      <AutomatedCampaigns
        words={{ currency: "USD", itemName: () => "Gulab Jamun" }}
      />
    </Providers>,
  );
const edit = (slug: string) =>
  render(
    <Providers>
      <CampaignEditor slug={slug} />
    </Providers>,
  );
const saved = () => sent.filter((one) => one.what.startsWith("save"));

describe("the automated campaigns", () => {
  it("shows what each one gives and brought in, and switches it on", async () => {
    list();
    const card = await screen.findByRole("row", { name: /We miss you/ });
    expect(card).toHaveTextContent("15% off");
    expect(card).toHaveTextContent("$96.00");
    await userEvent.click(within(card).getByRole("switch"));
    await waitFor(() => expect(within(card).getByRole("switch")).toBeChecked());
    expect(saved()).toEqual([
      {
        what: "save WIN_BACK",
        ifMatch: '"2"',
        body: {
          enabled: true,
          subject: "We miss you",
          message: "Come back soon.",
          offer: "PERCENT_OFF",
          percentOff: "15",
          validDays: 14,
          afterCount: 30,
          remind: false,
          includePast: false,
        },
      },
    ]);
  });

  it("opens the campaign when something is still to be chosen", async () => {
    list();
    const card = await screen.findByRole("row", { name: /Birthday/ });
    expect(card).toHaveTextContent("Free item, not chosen");
    await userEvent.click(within(card).getByRole("switch"));
    expect(push).toHaveBeenCalledWith("/admin/promos/automated/birthday?on=1");
    expect(saved()).toEqual([]);
  });

  it("says why nothing would go out", async () => {
    readers = 0;
    guestEmailsOff = true;
    emails = [{ ...birthday, dishGone: true }];
    list();
    expect(await screen.findByText(/No subscribers yet/)).toBeVisible();
    expect(screen.getByText(/Emails to guests are off/)).toBeVisible();
    expect(screen.getByText(/Item is off the menu/)).toBeVisible();
  });

  it("says what went wrong when a switch is refused", async () => {
    refuse = { status: 422, code: "AUTOMATIC_EMAIL_DISH_NOT_FOUND" };
    list();
    const card = await screen.findByRole("row", { name: /We miss you/ });
    await userEvent.click(within(card).getByRole("switch"));
    expect(await screen.findByText(/This item isn’t available/)).toBeVisible();
  });

  it("is the owner's", async () => {
    roles = ["MANAGER"];
    edit("birthday");
    expect(
      await screen.findByText("Only owners can edit campaigns"),
    ).toBeVisible();
  });
});

describe("one automated campaign", () => {
  it("is switched on with its dish, previewed, tested and saved", async () => {
    address.search = "on=1";
    edit("birthday");
    const dish = await screen.findByLabelText("Item");
    expect(screen.getByRole("switch")).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Choose an item.")).toBeVisible();
    expect(saved()).toEqual([]);

    await screen.findByRole("option", { name: "Gulab Jamun" });
    await userEvent.selectOptions(dish, "Gulab Jamun");
    expect(screen.queryByText("Choose an item.")).toBeNull();
    const shown = await screen.findByTitle("Preview of Birthday");
    expect(shown).toHaveAttribute("sandbox", "");
    expect(shown).toHaveAttribute("srcdoc", "<p>Come back soon.</p>");
    await userEvent.click(
      screen.getByRole("button", { name: "Send me a test" }),
    );
    expect(
      await screen.findByText(/Test sent to owner@example.test/),
    ).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/Campaign is on/)).toBeVisible();
    expect(saved()[0]).toMatchObject({
      what: "save BIRTHDAY",
      ifMatch: '"0"',
      body: { enabled: true, offer: "FREE_DISH", freeItemId: "i1" },
    });
  });

  it("keeps what was typed when somebody else changed it", async () => {
    refuse = { status: 412, code: "PRECONDITION_FAILED" };
    edit("win-back");
    const subject = await screen.findByLabelText("Subject");
    await userEvent.clear(subject);
    await userEvent.type(subject, "Hello again");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Someone else changed this")).toBeVisible();
    refuse = undefined;
    await userEvent.click(
      screen.getByRole("button", { name: "Load the newer version" }),
    );
    expect(subject).toHaveValue("Hello again");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/Campaign is off/)).toBeVisible();
  });
});

describe("the rules of the form", () => {
  const form = formOf(missed);
  it("reads what was typed, and leaves out what the offer does not use", () => {
    expect(
      checkForm("WIN_BACK", {
        ...form,
        offer: "SPEND_AND_SAVE",
        amountOff: " 5.50 ",
        minimumOrder: "20",
      }).request,
    ).toMatchObject({
      offer: "AMOUNT_OFF",
      amountOff: "5.50",
      minimumOrder: "20",
    });
    expect(
      checkForm("WIN_BACK", {
        ...form,
        offer: "AMOUNT_OFF",
        amountOff: "5",
        minimumOrder: "20",
      }).request,
    ).not.toHaveProperty("minimumOrder");
    const words = checkForm("WELCOME", {
      ...form,
      offer: "NONE",
      minimumOrder: "20",
      remind: true,
    }).request;
    expect(words).not.toHaveProperty("percentOff");
    expect(words).not.toHaveProperty("minimumOrder");
    expect(words).toMatchObject({ remind: false, includePast: false });
  });

  it.each([
    ["WIN_BACK", { percentOff: "0" }, "percentOff"],
    ["WIN_BACK", { percentOff: "101" }, "percentOff"],
    ["WIN_BACK", { offer: "AMOUNT_OFF", amountOff: "five" }, "amountOff"],
    ["WIN_BACK", { minimumOrder: "-1" }, "minimumOrder"],
    ["WIN_BACK", { offer: "SPEND_AND_SAVE", amountOff: "5" }, "minimumOrder"],
    [
      "WIN_BACK",
      { offer: "SPEND_AND_SAVE", amountOff: "30", minimumOrder: "20" },
      "amountOff",
    ],
    ["WIN_BACK", { validDays: "0" }, "validDays"],
    ["WIN_BACK", { subject: " " }, "subject"],
    ["WIN_BACK", { message: "" }, "message"],
    ["WIN_BACK", { offer: "NONE", enabled: true }, "offer"],
    ["BIRTHDAY", { afterCount: "31" }, "afterCount"],
    ["THANK_YOU", { afterCount: "1" }, "afterCount"],
    ["BIRTHDAY", { offer: "FREE_DISH", enabled: true }, "freeItemId"],
  ] as const)("%s refuses %o", (kind, change, field) => {
    const { errors, request } = checkForm(kind, { ...form, ...change });
    expect(Object.keys(errors)).toEqual([field]);
    expect(request).toBeUndefined();
  });

  it("says each email's days and orders in words", () => {
    const who = (slug: string, count: number) =>
      automatedCampaigns.find((one) => one.slug === slug)?.who(count);
    expect(who("birthday", 1)).toContain("1 day before");
    expect(who("frequent-guest", 2)).toContain("every 2nd order");
    expect(who("frequent-guest", 3)).toContain("every 3rd order");
    expect(who("frequent-guest", 11)).toContain("every 11th order");
    expect(who("frequent-guest", 21)).toContain("every 21st order");
  });

  it("says offers and sales in the restaurant's money", () => {
    const words = { currency: "USD", itemName: () => undefined };
    expect(offerLine({ offer: "AMOUNT_OFF", amountOff: "5.00" }, words)).toBe(
      "$5 off",
    );
    const spend = {
      offer: "AMOUNT_OFF",
      amountOff: "5.00",
      minimumOrder: "30.00",
    } as const;
    expect(offerLine(spend, words)).toBe("Spend $30, get $5 off");
    expect(formOf(spend).offer).toBe("SPEND_AND_SAVE");
    expect(
      offerLine(
        { offer: "PERCENT_OFF", percentOff: "15.00", minimumOrder: "20.00" },
        words,
      ),
    ).toBe("15% off orders of $20 or more");
    expect(
      offerLine(
        { offer: "FREE_DISH", freeItemId: "gone", minimumOrder: "12.50" },
        words,
      ),
    ).toBe("Free item on orders of $12.50 or more");
    expect(offerLine({ offer: "NONE" }, words)).toBe("No offer");
    expect(offerLine({ offer: "FREE_DISH", freeItemId: "gone" }, words)).toBe(
      "Free item",
    );
    expect(salesLine({})).toBe("–");
  });

  it.each([
    ["AUTOMATIC_EMAIL_NEEDS_OFFER", /Choose an offer first/],
    ["AUTOMATIC_EMAIL_INVALID", /Check the days and amounts/],
    ["AUTOMATIC_EMAIL_NEEDS_LOCATION", /Add an open location first/],
    ["MAIL_SERVER_REFUSED", /Check your email settings/],
  ])("%s has its own words", (code, words) => {
    expect(
      campaignProblem(
        new ApiProblem({ code }, new Response(null, { status: 422 })),
      ),
    ).toMatch(words);
  });
});

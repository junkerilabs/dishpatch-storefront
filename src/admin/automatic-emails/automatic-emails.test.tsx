import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AutomaticEmailResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { EmailEditor } from "./email-editor";
import {
  checkForm,
  emailKinds,
  emailProblem,
  formOf,
  offerLine,
  salesLine,
} from "./email-rules";
import { AutomaticEmails } from "./emails-screen";

const address = { search: "" };
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/automatic-emails",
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
      <AutomaticEmails />
    </Providers>,
  );
const edit = (slug: string) =>
  render(
    <Providers>
      <EmailEditor slug={slug} />
    </Providers>,
  );
const saved = () => sent.filter((one) => one.what.startsWith("save"));

describe("the list of automatic emails", () => {
  it("shows what each one gives and brought in, and switches it on", async () => {
    list();
    const card = await screen.findByRole("region", { name: "We miss you" });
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

  it("opens the email when something is still to be chosen", async () => {
    list();
    const card = await screen.findByRole("region", { name: "Birthday treat" });
    expect(card).toHaveTextContent("A free dish, not chosen yet");
    await userEvent.click(within(card).getByRole("switch"));
    expect(push).toHaveBeenCalledWith("/admin/automatic-emails/birthday?on=1");
    expect(saved()).toEqual([]);
  });

  it("says why nothing would go out", async () => {
    readers = 0;
    guestEmailsOff = true;
    emails = [{ ...birthday, dishGone: true }];
    list();
    expect(
      await screen.findByText(/No guest has asked for offers yet/),
    ).toBeVisible();
    expect(screen.getByText(/Nothing goes out until/)).toBeVisible();
    expect(screen.getByText(/The free dish left the menu/)).toBeVisible();
  });

  it("says what went wrong when a switch is refused", async () => {
    refuse = { status: 422, code: "AUTOMATIC_EMAIL_DISH_NOT_FOUND" };
    list();
    const card = await screen.findByRole("region", { name: "We miss you" });
    await userEvent.click(within(card).getByRole("switch"));
    expect(
      await screen.findByText(/Guests cannot order that dish now/),
    ).toBeVisible();
  });

  it("is the owner's", async () => {
    roles = ["MANAGER"];
    list();
    expect(
      await screen.findByText("These emails are an owner’s to set up"),
    ).toBeVisible();
  });
});

describe("one automatic email", () => {
  it("is switched on with its dish, previewed, tested and saved", async () => {
    address.search = "on=1";
    edit("birthday");
    const dish = await screen.findByLabelText("Dish that is free");
    expect(screen.getByRole("switch")).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Choose the dish.")).toBeVisible();
    expect(saved()).toEqual([]);

    await screen.findByRole("option", { name: "Gulab Jamun" });
    await userEvent.selectOptions(dish, "Gulab Jamun");
    expect(screen.queryByText("Choose the dish.")).toBeNull();
    const shown = await screen.findByTitle("Preview of Birthday treat");
    expect(shown).toHaveAttribute("sandbox", "");
    expect(shown).toHaveAttribute("srcdoc", "<p>Come back soon.</p>");
    await userEvent.click(
      screen.getByRole("button", { name: "Send me a test" }),
    );
    expect(await screen.findByText(/Sent to owner@example.test/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/The email is on/)).toBeVisible();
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
    expect(await screen.findByText(/The email is off/)).toBeVisible();
  });
});

describe("the rules of the form", () => {
  const form = formOf(missed);
  it("reads what was typed, and leaves out what the offer does not use", () => {
    expect(
      checkForm("WIN_BACK", {
        ...form,
        offer: "AMOUNT_OFF",
        amountOff: " 5.50 ",
        minimumOrder: "20",
      }).request,
    ).toMatchObject({ amountOff: "5.50", minimumOrder: "20" });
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
      emailKinds.find((one) => one.slug === slug)?.who(count);
    expect(who("birthday", 1)).toContain("a day before");
    expect(who("thank-you", 2)).toContain("every 2nd order");
    expect(who("thank-you", 3)).toContain("every 3rd order");
    expect(who("thank-you", 11)).toContain("every 11th order");
    expect(who("thank-you", 21)).toContain("every 21st order");
  });

  it("says offers and sales in the restaurant's money", () => {
    const words = { currency: "USD", itemName: () => undefined };
    expect(offerLine({ offer: "AMOUNT_OFF", amountOff: "5.00" }, words)).toBe(
      "$5.00 off",
    );
    expect(offerLine({ offer: "NONE" }, words)).toBe("Words only, no offer");
    expect(offerLine({ offer: "FREE_DISH", freeItemId: "gone" }, words)).toBe(
      "A free dish",
    );
    expect(salesLine({})).toBe("–");
  });

  it.each([
    ["AUTOMATIC_EMAIL_NEEDS_OFFER", /Choose what guests get/],
    ["AUTOMATIC_EMAIL_INVALID", /do not fit together/],
    ["AUTOMATIC_EMAIL_NEEDS_LOCATION", /Open a location first/],
    ["MAIL_SERVER_REFUSED", /Check your email account/],
  ])("%s has its own words", (code, words) => {
    expect(
      emailProblem(
        new ApiProblem({ code }, new Response(null, { status: 422 })),
      ),
    ).toMatch(words);
  });
});

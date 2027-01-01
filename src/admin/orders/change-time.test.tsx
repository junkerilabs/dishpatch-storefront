import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { format, parseISO } from "date-fns";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { OrderPage } from "./order-page";

const id = "00000000-0000-4000-8000-000000000100";
vi.mock("next/navigation", () => ({
  useParams: () => ({ id }),
  usePathname: () => `/admin/orders/${id}`,
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "s", roles: ["STAFF"], managedLocationIds: ["loc"] },
  }),
}));

// A zone no test machine is set to, five and three quarter hours ahead of
// UTC, so a time shown on another clock would be seen.
const zone = "Asia/Kathmandu";
const day = (ahead: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(
    Date.now() + ahead * 24 * 3600_000,
  );
/** An hour of the restaurant's own day, some days ahead. */
const at = (ahead: number, clock: string) =>
  new Date(`${day(ahead)}T${clock}:00+05:45`).toISOString();

type Refusal = { status: number; code?: string };
let order: Record<string, unknown>;
let version: number;
let printed: object[];
/** The times the backend offers, by day. */
let offered: Record<string, string[]>;
let asked: URLSearchParams[];
let sent: { body: unknown; ifMatch: string | null }[];
let refusal: Refusal | undefined;

beforeEach(() => {
  version = 3;
  printed = [];
  asked = [];
  sent = [];
  refusal = undefined;
  offered = {
    [day(1)]: [at(1, "18:00"), at(1, "18:30")],
    [day(2)]: [at(2, "12:15")],
  };
  order = {
    id,
    orderNumber: "A-101",
    locationId: "loc",
    status: "CONFIRMED",
    fulfillment: "PICKUP",
    payment: "CASH_DUE",
    paymentMethod: "CASH_ON_PICKUP",
    placedAt: "2026-07-01T16:00:00Z",
    requestedTime: at(1, "18:00"),
    customer: { name: "Maya Tamang", email: "maya@example.test" },
    totals: { currency: "USD", total: "13.50", subtotal: "13.50" },
    lines: [],
    history: [],
  };
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [{ id: "loc", name: "Maple Avenue", timeZone: zone }],
      }),
    ),
    http.get(`*/api/v1/orders/${id}`, () =>
      HttpResponse.json(order, { headers: { ETag: `"${version}"` } }),
    ),
    http.get("*/api/v1/locations/loc/orders/:order/print-jobs", () =>
      HttpResponse.json({ content: printed }),
    ),
    http.get("*/api/v1/locations/loc/order-times", ({ request }) => {
      const search = new URL(request.url).searchParams;
      asked.push(search);
      const date = search.get("date") ?? "";
      return HttpResponse.json({
        date,
        lastDate: day(3),
        timeZone: zone,
        times: offered[date] ?? [],
      });
    }),
    http.patch(`*/api/v1/orders/${id}/requested-time`, async ({ request }) => {
      const body = (await request.json()) as { requestedTime: string };
      sent.push({ body, ifMatch: request.headers.get("If-Match") });
      if (refusal)
        return HttpResponse.json(
          { code: refusal.code, title: "Refused" },
          { status: refusal.status },
        );
      order = { ...order, ...body };
      version += 1;
      return HttpResponse.json(order, {
        headers: { ETag: `"${version}"` },
      });
    }),
  );
});

const show = () =>
  render(
    <Providers>
      <OrderPage />
    </Providers>,
  );
const button = () => screen.findByRole("button", { name: "Change time" });
/** Opens the dialog and waits for its times. */
async function open() {
  const user = userEvent.setup();
  show();
  await user.click(await button());
  const dialog = within(await screen.findByRole("dialog"));
  await dialog.findByText(/open on|No times are open/);
  return {
    user,
    dialog,
    /** One of the times listed, such as "6:30 pm". */
    time: (name: string | RegExp) => dialog.getByRole("button", { name }),
    /** A day on the calendar, some days from now. */
    day: (ahead: number) =>
      dialog.getByRole("button", { name: new RegExp(dayName(ahead)) }),
    confirm: dialog.getByRole("button", { name: "Change time" }),
  };
}
/** "March 5th, 2026", as the calendar calls a day. */
const dayName = (ahead: number) =>
  format(parseISO(day(ahead)), "MMMM do, yyyy");
const listed = (dialog: ReturnType<typeof within>) =>
  within(dialog.getByRole("group", { name: "Time" }))
    .getAllByRole("button")
    .map((one) => one.textContent);

describe("the button that changes an order's time", () => {
  it("is there for staff until the kitchen starts the order", async () => {
    show();
    expect(await button()).toBeEnabled();
  });

  it.each([
    ["the kitchen has started", { status: "PREPARING" }],
    ["was cancelled", { status: "CANCELLED" }],
    ["waits for its card payment", { payment: "AWAITING_CARD_PAYMENT" }],
  ])("is not there for an order that %s", async (_, change) => {
    order = { ...order, ...change };
    show();
    expect(await screen.findByText("Scheduled order")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Change time" })).toBeNull();
  });

  it("is not there for an order for as soon as possible", async () => {
    order = { ...order, requestedTime: undefined };
    show();
    await screen.findByRole("heading", { name: "Order #A-101" });
    expect(screen.queryByRole("button", { name: "Change time" })).toBeNull();
  });
});

describe("changing an order's time", () => {
  it("offers the location's own days and times, from the order's day on", async () => {
    const { user, day: on, time, confirm, dialog } = await open();
    expect(on(1)).toHaveAccessibleName(/selected/);
    expect(listed(dialog)).toEqual(["6:00 pm now", "6:30 pm"]);
    expect(time("6:00 pm now")).toBeDisabled();
    expect(confirm).toBeDisabled();
    expect(asked[0].get("fulfillment")).toBe("PICKUP");
    expect(asked[0].get("date")).toBe(day(1));
    expect(asked[0].has("catering")).toBe(false);

    // A time chosen is let go with its day.
    await user.click(time("6:30 pm"));
    expect(confirm).toBeEnabled();
    await user.click(on(2));
    await waitFor(() => expect(listed(dialog)).toEqual(["12:15 pm"]));
    expect(confirm).toBeDisabled();
    // Today and the third day have no times: greyed out.
    await waitFor(() => expect(asked).toHaveLength(4));
  });

  it("says before the change who is told and what must be printed again", async () => {
    const { dialog } = await open();
    expect(dialog.getByText(/It is for/)).toHaveTextContent(
      /It is for tomorrow at 6:00\sPM now\./,
    );
    expect(
      dialog.getByText("The customer gets an email with the new time."),
    ).toBeVisible();
    expect(
      dialog.getByText(/ticket that has already printed keeps the old time/),
    ).toBeVisible();
    expect(sent).toEqual([]);
  });

  it("sends the chosen time with the version just read, and shows the new one", async () => {
    const { user, time, confirm } = await open();
    await user.click(time("6:30 pm"));
    await user.click(confirm);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent).toEqual([
      { body: { requestedTime: at(1, "18:30") }, ifMatch: '"3"' },
    ]);
    expect(
      screen.getByText(
        /^This order is now for tomorrow at 6:30\sPM\. The customer gets an email\.$/,
      ),
    ).toBeVisible();
    expect(screen.getByText(/, not for now\./)).toHaveTextContent(
      /This order is for tomorrow at 6:30\sPM, not for now\./,
    );
  });

  it("asks for a reprint when the ticket is already on paper", async () => {
    printed = [{ id: "p", document: "KITCHEN_TICKET", outcome: "PRINTED" }];
    const { user, time, confirm } = await open();
    await user.click(time("6:30 pm"));
    await user.click(confirm);
    expect(
      await screen.findByText(/ticket shows the old time: print it again/),
    ).toBeVisible();
  });

  it("promises no email for an order without an address", async () => {
    order = { ...order, customer: { name: "Maya", phone: "+12175550188" } };
    const { user, dialog, time, confirm } = await open();
    expect(dialog.getByText(/tell the customer yourself/)).toBeVisible();
    expect(dialog.queryByText(/gets an email/)).toBeNull();
    await user.click(time("6:30 pm"));
    await user.click(confirm);
    expect(await screen.findByText(/This order is now for/)).toBeVisible();
    expect(screen.queryByText(/gets an email/)).toBeNull();
  });

  it("asks for catering times for a catering order", async () => {
    order = { ...order, catering: true };
    await open();
    expect(asked[0].get("catering")).toBe("true");
  });

  it("starts at today for an order whose day has passed", async () => {
    order = { ...order, requestedTime: at(-1, "18:00") };
    offered[day(0)] = [at(0, "23:45")];
    const { day: on } = await open();
    expect(on(0)).toHaveAccessibleName(/^Today, .*selected$/);
  });
});

describe("a time the backend refuses", () => {
  const refuse = async (as: Refusal) => {
    refusal = as;
    const opened = await open();
    await opened.user.click(opened.time("6:30 pm"));
    await opened.user.click(opened.confirm);
    return opened;
  };

  it.each([
    ["REQUESTED_TIME_NOT_AVAILABLE", 422, /no longer offered. Choose another/],
    ["REQUESTED_TIME_TOO_SOON", 422, /no longer offered. Choose another/],
    ["CATERING_DAY_FULL", 409, /all the catering orders it can take/],
    ["LOCATION_CLOSED", 409, /switched off for this location/],
    ["SCHEDULED_ORDERS_NOT_OFFERED", 422, /no longer takes orders for later/],
  ])(
    "%s keeps the dialog open, says why and reads the times again",
    async (code, status, why) => {
      const { dialog, time, confirm } = await refuse({ code, status });
      expect(await dialog.findByRole("alert")).toHaveTextContent(why);
      const again = () => asked.filter((one) => one.get("date") === day(1));
      await waitFor(() => expect(again()).toHaveLength(2));
      await dialog.findByRole("button", { name: "6:30 pm" });
      expect(time("6:30 pm")).toHaveAttribute("aria-pressed", "false");
      expect(confirm).toBeDisabled();
    },
  );

  it.each([
    [
      "the kitchen started it",
      422,
      "ORDER_RESCHEDULE_TOO_LATE",
      /can no longer/,
    ],
    ["someone changed it first", 412, "PRECONDITION_FAILED", /Someone else/],
  ])("closes the dialog and says so when %s", async (_, status, code, why) => {
    await refuse({ status, code });
    expect(await screen.findByText(why)).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends nothing when the order has moved on since it was shown", async () => {
    const { user, time, confirm } = await open();
    order = { ...order, requestedTime: at(2, "12:15") };
    await user.click(time("6:30 pm"));
    await user.click(confirm);
    expect(
      await screen.findByText(/Someone else changed this order/),
    ).toBeVisible();
    expect(sent).toEqual([]);
  });

  it("shows any other failure in the dialog, where it can be tried again", async () => {
    const { dialog, time } = await refuse({ status: 403, code: "FORBIDDEN" });
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Your role does not allow this.",
    );
    expect(time("6:30 pm")).toHaveAttribute("aria-pressed", "true");
  });

  it("offers to load the times again when they could not be", async () => {
    let down = true;
    server.use(
      http.get("*/api/v1/locations/loc/order-times", () =>
        down
          ? HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })
          : HttpResponse.json({ lastDate: day(3), times: [at(1, "18:30")] }),
      ),
    );
    const user = userEvent.setup();
    show();
    await user.click(await button());
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      await dialog.findByText("We could not load the times just now."),
    ).toBeVisible();
    down = false;
    await user.click(dialog.getByRole("button", { name: "Try again" }));
    expect(
      await dialog.findByRole("button", { name: "6:30 pm" }),
    ).toBeVisible();
  });
});

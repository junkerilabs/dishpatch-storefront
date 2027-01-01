import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  OrderDayResponse,
  SalesReportResponse,
} from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { Reports } from "./reports";
import { rangeOf, todayIn } from "./reports-rules";

const address = { search: "" };
const push = vi.fn((href: string) => {
  address.search = href.split("?")[1] ?? "";
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/reports",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace: vi.fn() }),
}));
const owner = { status: "signedIn", profile: { id: "o", roles: ["OWNER"] } };
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => owner,
}));
// The chart draws to a measured box, which jsdom does not have.
vi.mock("@/components/ui/chart", () => ({
  ChartContainer: () => null,
  ChartTooltip: () => null,
  ChartTooltipContent: () => null,
}));

const refuse = (status: number, code: string) =>
  HttpResponse.json(
    { code, status, title: code },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

const usd = {
  currency: "USD",
  totals: {
    // The sales hold tax and tips; the food and drink does not.
    sales: "49250.00",
    foodSales: "42830.40",
    tax: "3801.20",
    orders: 1718,
    averageOrder: "28.66",
    returningGuestOrders: 996,
    promoCodeOrders: 361,
    refunded: "412.60",
    serviceCharges: "86.40",
  },
  previous: {
    sales: "45183.49",
    foodSales: "39310.00",
    tax: "3489.10",
    orders: 1621,
    averageOrder: "27.92",
    returningGuestOrders: 875,
  },
  byHour: [
    { hour: 12, orders: 40, sales: "900.00" },
    { hour: 18, orders: 60, sales: "1500.00" },
  ],
  byWeekday: [
    { weekday: "MONDAY" as const, days: 4, orders: 40, sales: "900.00" },
    { weekday: "FRIDAY" as const, days: 5, orders: 60, sales: "1500.00" },
  ],
  byWeekdayAndHour: [
    { weekday: "MONDAY" as const, hour: 12, orders: 8 },
    { weekday: "FRIDAY" as const, hour: 18, orders: 50 },
  ],
  topByQuantity: [
    {
      menuItemId: "a",
      name: "Example dumplings",
      sold: 812,
      foodSales: "9338.00",
      shareOfSales: "0.19",
    },
    {
      menuItemId: "b",
      name: "Example platter",
      sold: 498,
      foodSales: "9719.00",
      shareOfSales: "0.2",
    },
  ],
  topBySales: [
    {
      menuItemId: "b",
      name: "Example platter",
      sold: 498,
      foodSales: "9719.00",
      shareOfSales: "0.2",
    },
  ],
  byFulfillment: [
    {
      fulfillment: "PICKUP" as const,
      orders: 61,
      sales: "1470.10",
      averageOrder: "24.10",
    },
    {
      fulfillment: "DELIVERY" as const,
      orders: 39,
      sales: "1396.20",
      averageOrder: "35.80",
    },
  ],
  byChannel: [
    { channel: "WEBSITE" as const, orders: 70, sales: "2000.00" },
    { channel: "TILL" as const, orders: 20, sales: "566.30" },
    { channel: "OTHER_TILL" as const, orders: 10, sales: "300.00" },
  ],
  byPaymentMethod: [
    { paymentMethod: "ONLINE" as const, orders: 90, sales: "2600.00" },
    { paymentMethod: "CASH_ON_PICKUP" as const, orders: 10, sales: "266.30" },
  ],
};

let report: SalesReportResponse;
let days: OrderDayResponse[];
let asked: URL[];
let refusal: string | undefined;
let daysFail: boolean;
const today = todayIn(undefined);
beforeEach(() => {
  address.search = "";
  push.mockClear();
  asked = [];
  refusal = undefined;
  daysFail = false;
  report = {
    previousFrom: "2026-10-24",
    previousTo: "2026-11-22",
    currencies: [usd],
  };
  days = [
    { date: today, currency: "USD", orders: 9, foodSales: "180.10" },
    { date: today, currency: "USD", orders: 5, foodSales: "100.20" },
  ];
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [
          { id: "loc-maple", name: "Maple Avenue" },
          { id: "loc-river", name: "Riverside" },
        ],
      }),
    ),
    http.get("*/api/v1/orders/analytics/summary", ({ request }) => {
      asked.push(new URL(request.url));
      return refusal ? refuse(400, refusal) : HttpResponse.json(report);
    }),
    http.get("*/api/v1/orders/analytics", () =>
      daysFail ? refuse(500, "INTERNAL") : HttpResponse.json({ days }),
    ),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
const show = () =>
  render(
    <Providers>
      <Reports />
    </Providers>,
  );
const totals = () => screen.findByLabelText("Totals");

describe("sales by channel", () => {
  it("has a line for each place that orders came from", async () => {
    show();
    await totals();
    const card = within(
      screen.getByRole("region", { name: "Sales by channel" }),
    );
    expect(card.getAllByRole("row").map((row) => row.textContent)).toEqual([
      "ChannelOrdersSales with tax and tips",
      "Website70$2,000.00",
      "Till20$566.30",
      "Other till10$300.00",
    ]);
  });

  it("is left out when the backend does not count it", async () => {
    report = { currencies: [{ ...usd, byChannel: undefined }] };
    show();
    await totals();
    expect(screen.queryByText("Sales by channel")).toBeNull();
  });
});

describe("the periods", () => {
  it("starts with 30 days, for all locations", async () => {
    show();
    await totals();
    const range = rangeOf(30, today);
    expect(asked[0].searchParams.get("from")).toBe(range.from);
    expect(asked[0].searchParams.get("to")).toBe(range.to);
    expect(asked[0].searchParams.get("locationId")).toBeNull();
    expect(screen.getByText(/· all locations$/)).toBeVisible();
    expect(screen.getByRole("button", { name: "30 days" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("ends on the restaurant's day for all locations, not the device's", async () => {
    // Friday evening in Chicago, and already Saturday on a device in Tokyo.
    vi.stubEnv("TZ", "Asia/Tokyo");
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-12-26T01:30:00Z"),
    });
    server.use(
      http.get("*/api/v1/locations", () =>
        HttpResponse.json({
          content: [
            { id: "loc-maple", name: "Maple", timeZone: "America/Chicago" },
            { id: "loc-river", name: "River", timeZone: "America/Chicago" },
          ],
        }),
      ),
    );
    show();
    await totals();
    expect(asked[0].searchParams.get("to")).toBe("2026-12-25");
  });

  it.each([
    ["7", 7],
    ["90", 90],
  ])("asks for %s days", async (period, length) => {
    address.search = `period=${period}&location=loc-maple`;
    show();
    await totals();
    const range = rangeOf(length, today);
    expect(asked[0].searchParams.get("from")).toBe(range.from);
    expect(asked[0].searchParams.get("locationId")).toBe("loc-maple");
    expect(screen.getByText(/· Maple Avenue$/)).toBeVisible();
    expect(
      screen.getAllByText(`vs the ${period} days before`).length,
    ).toBeGreaterThan(0);
  });

  it("puts the chosen period in the address", async () => {
    const user = userEvent.setup();
    show();
    await totals();
    await user.click(screen.getByRole("button", { name: "7 days" }));
    expect(push).toHaveBeenLastCalledWith("/admin/reports?period=7");
    await user.click(screen.getByRole("button", { name: "Custom" }));
    const range = rangeOf(30, today);
    expect(push).toHaveBeenLastCalledWith(
      expect.stringContaining(`from=${range.from}`),
    );
  });

  it("shows a custom period, and says it is at most 366 days", async () => {
    address.search = "period=custom&from=2026-01-01&to=2026-01-31";
    const user = userEvent.setup();
    show();
    await totals();
    expect(asked[0].searchParams.get("from")).toBe("2026-01-01");
    expect(asked[0].searchParams.get("to")).toBe("2026-01-31");
    expect(screen.getByText("A period can be at most 366 days.")).toBeVisible();
    expect(screen.getAllByText("vs Oct 24 to Nov 22").length).toBeGreaterThan(
      0,
    );

    // A period that is too long is not asked for.
    const first = screen.getByLabelText("First day");
    await user.clear(first);
    await user.type(first, "2024-12-31");
    await user.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /A period can be at most 366 days\. This one is \d+\./,
    );
    expect(push).not.toHaveBeenCalled();

    await user.clear(first);
    await user.type(first, "2026-01-10");
    await user.click(screen.getByRole("button", { name: "Show" }));
    expect(push).toHaveBeenLastCalledWith(
      expect.stringContaining("from=2026-01-10"),
    );
  });

  it("asks for nothing while the custom period in the address is wrong", async () => {
    address.search = "period=custom&from=2026-02-10&to=2026-02-01";
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The last day is before the first day.",
    );
    expect(asked).toEqual([]);
    expect(screen.getByRole("button", { name: /Export CSV/ })).toBeDisabled();
  });

  it("says so when the backend refuses the period", async () => {
    refusal = "REPORT_RANGE_INVALID";
    show();
    expect(
      await screen.findByText("This period cannot be shown"),
    ).toBeVisible();
  });
});

describe("the numbers", () => {
  it("says how much of the sales tax the delivery services pay", async () => {
    server.use(
      http.get("*/api/v1/orders/analytics/summary", () =>
        HttpResponse.json({
          currencies: [
            {
              ...usd,
              totals: { ...usd.totals, deliveryServiceTax: "120.40" },
            },
          ],
        }),
      ),
    );
    show();
    expect(await totals()).toHaveTextContent(
      "$120.40 is on Grubhub, DoorDash and Uber Eats orders.",
    );
  });

  it("says of each money figure whether tax and tips are in it", async () => {
    const user = userEvent.setup();
    show();
    const band = await totals();
    // Sales and food and drink differ by the tax, tips and fees, so both
    // are shown and each says what it holds.
    const tile = (label: string) =>
      within(band).getByText(label, { exact: true }).closest("div");
    expect(tile("Sales")).toHaveTextContent(
      "$49,250.00With tax, tips and fees, before refunds",
    );
    expect(tile("Food and drink")).toHaveTextContent(
      "$42,830.40After discounts, before tax, tips and fees",
    );
    expect(tile("Sales tax")).toHaveTextContent(
      "Sales tax$3,801.20Charged on these orders, before refunds9% up",
    );
    expect(tile("Average order")).toHaveTextContent(
      "Food and drink, before tax and tips",
    );
    const perDay = screen.getByRole("region", {
      name: "Food and drink per day",
    });
    expect(perDay).toHaveTextContent(
      "After discounts, before tax, tips and fees",
    );
    expect(
      screen.getByRole("columnheader", { name: "Share of food and drink" }),
    ).toBeVisible();
    const pay = screen.getByRole("region", { name: "Ways to pay" });
    expect(
      within(pay).getByRole("columnheader", {
        name: "Sales with tax and tips",
      }),
    ).toBeVisible();
    const how = screen.getByRole("region", { name: "How guests order" });
    await user.click(within(how).getByRole("button", { name: /table/i }));
    expect(
      within(how).getByRole("columnheader", {
        name: "Average order, food and drink",
      }),
    ).toBeVisible();
    // No money column is left called just "Sales".
    expect(
      screen.queryByRole("columnheader", { name: "Sales" }),
    ).not.toBeInTheDocument();
  });

  it("shows the totals with the change from the server's earlier totals", async () => {
    show();
    const band = await totals();
    expect(within(band).getByText("$49,250.00")).toBeVisible();
    expect(within(band).getByText("1,718")).toBeVisible();
    expect(within(band).getByText("$28.66")).toBeVisible();
    expect(within(band).getByText("58%")).toBeVisible();
    // 9% and 6% up, $0.74 up, and 58% against 54%.
    expect(band).toHaveTextContent("9% up");
    expect(band).toHaveTextContent("6% up");
    expect(band).toHaveTextContent("$0.74 up");
    expect(band).toHaveTextContent("4 pts up");
  });

  it("leaves out what the backend did not send", async () => {
    report = {
      currencies: [
        {
          currency: "USD",
          totals: { sales: "100.00", orders: 4, averageOrder: "25.00" },
          previous: { sales: "0.00", orders: 0 },
        },
      ],
    };
    show();
    const band = await totals();
    expect(within(band).queryByText("Orders from regulars")).toBeNull();
    // Nothing to compare with: no arrow and no made-up percent.
    expect(band).not.toHaveTextContent(/up|down|%/);
    for (const title of [
      "When orders come in",
      "Best sellers",
      "How guests order",
      "Ways to pay",
    ])
      expect(screen.queryByRole("heading", { name: title })).toBeNull();
  });

  it("shows two currencies apart, never added", async () => {
    report = {
      currencies: [
        usd,
        {
          currency: "CAD",
          totals: { sales: "95.00", orders: 4, averageOrder: "23.75" },
          previous: {},
        },
      ],
    };
    show();
    const first = await screen.findByRole("region", { name: "Report in USD" });
    const second = screen.getByRole("region", { name: "Report in CAD" });
    expect(within(first).getByText("$49,250.00")).toBeVisible();
    expect(within(second).getByText("CA$95.00")).toBeVisible();
    expect(screen.queryByText("$49,345.00")).toBeNull();
  });

  it("says so when the period had no orders", async () => {
    report = { currencies: [] };
    show();
    expect(await screen.findByText("No orders in this period")).toBeVisible();
    expect(screen.getByRole("button", { name: /Export CSV/ })).toBeDisabled();
  });

  it("reads sales per day as a table, a day's rows added", async () => {
    const user = userEvent.setup();
    show();
    await totals();
    const card = screen.getByRole("region", { name: "Food and drink per day" });
    await user.click(
      await within(card).findByRole("button", { name: "View as table" }),
    );
    const table = within(card).getByRole("table", {
      name: "Food and drink per day",
    });
    expect(within(table).getAllByRole("row")).toHaveLength(31);
    const last = within(table).getAllByRole("row").at(-1) as HTMLElement;
    expect(last).toHaveTextContent("14");
    expect(last).toHaveTextContent("$280.30");
    expect(
      within(card).getByRole("button", { name: "View as chart" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the totals when the days cannot be loaded", async () => {
    daysFail = true;
    show();
    await totals();
    expect(
      await screen.findByText(/The days could not be loaded/),
    ).toBeVisible();
  });

  it("shows when orders come in as a grid and as tables", async () => {
    const user = userEvent.setup();
    show();
    await totals();
    const card = screen.getByRole("region", { name: "When orders come in" });
    const grid = within(card).getByRole("table", {
      name: "Average orders per hour by day of the week",
    });
    // 8 orders over 4 Mondays, 50 over 5 Fridays.
    expect(
      within(grid).getByTitle("Mon 12 pm: about 2 orders"),
    ).toBeInTheDocument();
    expect(
      within(grid).getByTitle("Fri 6 pm: about 10 orders"),
    ).toBeInTheDocument();
    await user.click(
      within(card).getByRole("button", { name: "View as table" }),
    );
    expect(
      within(card).getByRole("table", { name: "Orders by weekday" }),
    ).toHaveTextContent("Friday560$1,500.00");
    expect(
      within(card).getByRole("table", { name: "Orders by hour" }),
    ).toHaveTextContent("6 pm60$1,500.00");
  });

  it("lists best sellers by number and by sales", async () => {
    const user = userEvent.setup();
    show();
    await totals();
    const card = screen.getByRole("region", { name: "Best sellers" });
    const rows = () =>
      within(card)
        .getAllByRole("rowheader")
        .map((cell) => cell.textContent);
    expect(rows()).toEqual(["Example dumplings", "Example platter"]);
    expect(card).toHaveTextContent("812$9,338.0019%");
    await user.click(within(card).getByRole("button", { name: "By sales" }));
    expect(rows()).toEqual(["Example platter"]);
    expect(card).toHaveTextContent("20%");
  });

  it("shows what staff took off, by who did", async () => {
    server.use(
      http.get("*/api/v1/orders/analytics/summary", () =>
        HttpResponse.json({
          currencies: [
            {
              ...usd,
              discountsByPerson: [
                {
                  userId: "asha",
                  name: "Asha Rai",
                  orders: 3,
                  amount: "25.50",
                  wholeOrders: "4.00",
                  dishes: "12.50",
                  freeDishes: 2,
                  freeAmount: "9.00",
                },
                {
                  userId: "gone",
                  orders: 1,
                  amount: "1.00",
                  wholeOrders: "1.00",
                  dishes: "0.00",
                  freeDishes: 0,
                  freeAmount: "0.00",
                },
              ],
            },
          ],
        }),
      ),
    );
    show();
    await totals();
    const card = screen.getByRole("region", { name: "What staff took off" });
    expect(
      within(card).getByRole("row", { name: /^Asha Rai/ }),
    ).toHaveTextContent("Asha Rai3$4.00$12.502 for $9.00$25.50");
    // Whoever left has no name any more.
    expect(
      within(card).getByRole("row", { name: /^Somebody/ }),
    ).toHaveTextContent("Somebody1$1.00$0.000$1.00");
  });

  it("lists the orders without sales tax", async () => {
    server.use(
      http.get("*/api/v1/orders/analytics/summary", () =>
        HttpResponse.json({
          currencies: [
            {
              ...usd,
              totals: { ...usd.totals, taxExemptSales: "28.00" },
              taxExempt: [
                {
                  orderId: "o7",
                  orderNumber: "MAIN-7",
                  placedAt: "2026-12-21T17:30:00Z",
                  name: "Lincoln School",
                  number: "E-123456",
                  foodSales: "28.00",
                  refunded: "3.50",
                },
              ],
            },
          ],
        }),
      ),
    );
    show();
    await totals();
    const card = screen.getByRole("region", { name: "Tax exempt orders" });
    expect(within(card).getByRole("row", { name: /MAIN-7/ })).toHaveTextContent(
      "MAIN-7Dec 21Lincoln SchoolE-123456$28.00$3.50",
    );
    expect(within(card).getByRole("link", { name: "MAIN-7" })).toHaveAttribute(
      "href",
      expect.stringContaining("/orders/o7"),
    );
    expect(
      screen.getByText(
        "None on $28.00 of food and drink for tax exempt buyers.",
      ),
    ).toBeVisible();
  });

  it("shows how guests order and pay", async () => {
    const user = userEvent.setup();
    show();
    await totals();
    const card = screen.getByRole("region", { name: "How guests order" });
    expect(
      within(card).getByRole("img", {
        name: "Pickup 61 percent of orders, Delivery 39 percent of orders.",
      }),
    ).toBeVisible();
    expect(card).toHaveTextContent(
      "Average pickup order, food and drink$24.10",
    );
    expect(card).toHaveTextContent(
      "Average delivery order, food and drink$35.80",
    );
    expect(card).toHaveTextContent("Orders with a promo code21%");
    expect(card).toHaveTextContent("Service charges$86.40");
    expect(card).toHaveTextContent("Refunded$412.60 · 0.8% of sales");
    await user.click(
      within(card).getByRole("button", { name: "View as table" }),
    );
    expect(
      within(card).getByRole("table", { name: "How guests order" }),
    ).toHaveTextContent("Delivery39$1,396.20$35.80");

    const pay = screen.getByRole("region", { name: "Ways to pay" });
    expect(pay).toHaveTextContent("Card, online90$2,600.00");
    expect(pay).toHaveTextContent("Cash at pickup10$266.30");
  });

  it("exports what is shown as CSV", async () => {
    const made: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      made.push(blob);
      return "blob:report";
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    const user = userEvent.setup();
    show();
    await totals();
    const button = screen.getByRole("button", { name: /Export CSV/ });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(click).toHaveBeenCalled();
    const text = await made[0].text();
    expect(text).toContain(
      '"Sales (with tax, tips and fees, before refunds)",49250.00,45183.49',
    );
    expect(text).toContain("Example dumplings,812,9338.00,0.19");
    expect(text).toContain(`${today},14,280.30`);
    click.mockRestore();
  });
});

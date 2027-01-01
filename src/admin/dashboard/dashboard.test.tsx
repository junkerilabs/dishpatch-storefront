import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SalesReportResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { Dashboard } from "./dashboard";

const address = { search: "" };
const push = vi.fn((href: string) => {
  address.search = href.split("?")[1] ?? "";
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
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

let report: SalesReportResponse = {};
let asked: URL[] = [];
beforeEach(() => {
  address.search = "";
  asked = [];
  report = {
    previousFrom: "2026-12-18",
    previousTo: "2026-12-18",
    currencies: [
      {
        currency: "USD",
        totals: {
          sales: "412.50",
          orders: 18,
          averageOrder: "22.92",
          newGuests: 5,
          returningGuestOrders: 9,
          averageMinutesToReady: 21.4,
        },
        previous: {
          sales: "380.00",
          orders: 16,
          averageOrder: "23.75",
          returningGuestOrders: 8,
          averageMinutesToReady: 24,
        },
        byHour: [
          { hour: 11, orders: 0, sales: "0.00" },
          { hour: 12, orders: 7, sales: "150.25" },
          { hour: 13, orders: 0, sales: "0.00" },
          { hour: 18, orders: 9, sales: "214.00" },
          { hour: 20, orders: 0, sales: "0.00" },
        ],
        byFulfillment: [{ fulfillment: "PICKUP", orders: 12, sales: "260.50" }],
        topByQuantity: [
          { name: "Example dish", sold: 14, foodSales: "175.00" },
        ],
      },
    ],
  };
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({ content: [{ id: "loc-1", name: "Downtown" }] }),
    ),
    http.get("*/api/v1/orders/analytics/summary", ({ request }) => {
      asked.push(new URL(request.url));
      return HttpResponse.json(report);
    }),
    http.get("*/api/v1/locations/:id/printers", () =>
      HttpResponse.json({ content: [] }),
    ),
    http.get("*/api/v1/locations/:id/menu", () =>
      HttpResponse.json({ categories: [] }),
    ),
    http.get("*/api/v1/payments/flagged", () =>
      HttpResponse.json({ content: [], page: { totalElements: 0 } }),
    ),
    http.get("*/api/v1/orders", () =>
      HttpResponse.json({
        orders: [
          { id: "a", status: "PREPARING" },
          { id: "b", status: "READY" },
        ],
      }),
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
      <Dashboard />
    </Providers>,
  );

it("shows the backend's numbers as they are, beside the period before", async () => {
  show();
  const band = await screen.findByLabelText("Today");
  expect(within(band).getByText("$412.50")).toBeVisible();
  expect(within(band).getByText("from $380.00")).toBeVisible();
  expect(within(band).getByText("9%")).toBeVisible();
  expect(within(band).getByText("18")).toBeVisible();
  expect(within(band).getByText("from 16")).toBeVisible();
  // Minutes are rounded for reading; money never is. A shorter wait is good.
  expect(within(band).getByText("21 min")).toBeVisible();
  expect(within(band).getByText("from 24 min")).toBeVisible();
  expect(within(band).getByText("3 min").className).toContain("text-oktx");
  // A smaller average order is not.
  expect(within(band).getByText("3%").className).toContain("text-badtx");
  const guests = screen.getByRole("region", { name: "Guests" });
  expect(
    within(guests).getByRole("row", { name: "Came back 9 orders 8 orders" }),
  ).toBeVisible();
  expect(
    within(guests).getByRole("row", { name: "New 5 guests" }),
  ).toBeVisible();
  expect(screen.getByText("Compared with last Friday")).toBeVisible();
  expect(screen.getByText("2 open orders")).toBeVisible();

  // The chart can be read as a table, with the hours between the sales only.
  const hours = screen.getByRole("table", { name: "Sales by hour" });
  expect(
    within(hours)
      .getAllByRole("rowheader")
      .map((cell) => cell.textContent),
  ).toEqual(["12 pm", "1 pm", "6 pm"]);
  expect(within(hours).getByText("$150.25")).toBeInTheDocument();
  expect(screen.getByRole("rowheader", { name: "Example dish" })).toBeVisible();
  expect(screen.getByRole("rowheader", { name: "Pickup" })).toBeVisible();
});

it.each([
  { shown: "the one location", more: [] },
  // All locations at once: the first one's day.
  { shown: "all locations", more: [{ id: "loc-2", name: "Riverside" }] },
])(
  "takes today from the restaurant, not the device: $shown",
  async ({ more }) => {
    // Friday evening in Chicago, and already Saturday on a device in Tokyo.
    vi.stubEnv("TZ", "Asia/Tokyo");
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-12-26T01:30:00Z"),
    });
    expect(new Date().getDate()).toBe(26);
    server.use(
      http.get("*/api/v1/locations", () =>
        HttpResponse.json({
          content: [
            { id: "loc-1", name: "Downtown", timeZone: "America/Chicago" },
            ...more,
          ],
        }),
      ),
    );
    show();
    await screen.findByText("$412.50");
    expect(asked[0]?.searchParams.get("from")).toBe("2026-12-25");
    expect(asked[0]?.searchParams.get("to")).toBe("2026-12-25");
  },
);

it("asks for each period, ending today", async () => {
  const user = userEvent.setup();
  const view = show();
  await screen.findByText("$412.50");
  expect(asked[0]?.searchParams.get("from")).toBe(
    asked[0]?.searchParams.get("to"),
  );
  for (const [label, days] of [
    ["7 days", 6],
    ["30 days", 29],
  ] as const) {
    await user.click(screen.getByRole("button", { name: label }));
    view.rerender(
      <Providers>
        <Dashboard />
      </Providers>,
    );
    await vi.waitFor(() => {
      const last = asked.at(-1)?.searchParams;
      const span =
        (Date.parse(`${last?.get("to")}T12:00:00`) -
          Date.parse(`${last?.get("from")}T12:00:00`)) /
        86_400_000;
      expect(Math.round(span)).toBe(days);
    });
    expect(screen.getByRole("button", { name: label })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }
});

it("shows two currencies apart, never added together", async () => {
  report.currencies?.push({
    currency: "CAD",
    totals: { sales: "95.00", orders: 4, averageOrder: "23.75" },
    previous: {},
  });
  show();
  const usd = await screen.findByRole("region", { name: "Sales in USD" });
  const cad = screen.getByRole("region", { name: "Sales in CAD" });
  expect(within(usd).getByText("$412.50")).toBeVisible();
  expect(within(cad).getByText("CA$95.00")).toBeVisible();
  expect(screen.queryByText(/507\.50/)).toBeNull();
});

it("leaves out a box the backend did not fill", async () => {
  report.currencies = [
    {
      currency: "USD",
      totals: { sales: "20.00", orders: 1, averageOrder: "20.00" },
      previous: {},
    },
  ];
  show();
  expect(await screen.findAllByText("$20.00")).toHaveLength(2);
  for (const title of [
    "Sales by hour",
    "Best sellers",
    "Pickup and delivery",
    "Guests",
    "Ready in",
  ])
    expect(screen.queryByText(title)).toBeNull();
});

it("a restaurant with no orders sees what to set up next", async () => {
  report = { currencies: [] };
  show();
  expect(await screen.findByText("No orders in this period yet")).toBeVisible();
  expect(screen.getByRole("link", { name: "Check your menu" })).toHaveAttribute(
    "href",
    "/admin/menu",
  );
  expect(
    screen.getByRole("link", { name: "Set up card payments" }),
  ).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Set your sales tax rate" }),
  ).toHaveAttribute("href", "/admin/settings?tab=fees");
  expect(screen.queryByText("Sales")).toBeNull();
});

it("lists what waits for a person, each with one way to settle it", async () => {
  server.use(
    http.get("*/api/v1/orders", () =>
      HttpResponse.json({
        orders: [
          {
            id: "late",
            orderNumber: "A-102",
            status: "CONFIRMED",
            payment: "PAID",
            placedAt: new Date(Date.now() - 12.5 * 60_000).toISOString(),
          },
        ],
      }),
    ),
    http.get("*/api/v1/locations/loc-1/printers", () =>
      HttpResponse.json({
        content: [{ id: "p", role: "KITCHEN", online: false }],
      }),
    ),
    http.get("*/api/v1/locations/loc-1/menu", () =>
      HttpResponse.json({
        categories: [
          { items: [{ id: "d", name: "Thukpa", available: false }] },
        ],
      }),
    ),
    http.get("*/api/v1/payments/flagged", () =>
      HttpResponse.json({
        content: [
          { locationId: "loc-1", amount: "186.40", currency: "USD" },
          { locationId: "not-mine", amount: "1.00", currency: "USD" },
        ],
      }),
    ),
  );
  show();
  const list = within(await screen.findByRole("region", { name: "Needs you" }));
  const row = async (title: string) =>
    within((await list.findByText(title)).closest("li") as HTMLElement);
  const late = await row("1 order not started");
  expect(late.getByText("#A-102, 12 min ago")).toBeVisible();
  expect(late.getByRole("link", { name: "See order" })).toHaveAttribute(
    "href",
    "/admin/orders/late",
  );
  const printer = await row("Kitchen printer is offline");
  expect(printer.getByRole("link")).toHaveAttribute(
    "href",
    "/admin/settings?location=loc-1&tab=printers",
  );
  expect((await row("1 dish sold out")).getByText("Thukpa")).toBeVisible();
  expect((await row("1 payment to check")).getByText("$186.40")).toBeVisible();
});

it("shows no list when nothing waits", async () => {
  show();
  await screen.findByText("$412.50");
  expect(screen.queryByRole("region", { name: "Needs you" })).toBeNull();
});

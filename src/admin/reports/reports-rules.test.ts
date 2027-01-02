import { describe, expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  beforeWords,
  customProblem,
  daysIn,
  eachDay,
  heatLevel,
  heatOf,
  moneyChange,
  percentChange,
  pointsChange,
  rangeOf,
  rangeRefused,
  rangeWords,
  regulars,
  reportCsv,
  salesPerDay,
  share,
  todayIn,
  waysToPay,
} from "./reports-rules";

describe("periods", () => {
  it("ends a period today and counts both ends", () => {
    expect(rangeOf(7, "2026-12-22")).toEqual({
      from: "2026-12-16",
      to: "2026-12-22",
    });
    expect(rangeOf(30, "2026-12-22").from).toBe("2026-11-23");
    expect(rangeOf(90, "2026-03-01").from).toBe("2025-12-02");
    expect(daysIn("2026-11-23", "2026-12-22")).toBe(30);
  });

  it("takes today from the location's time zone", () => {
    const late = new Date("2026-12-23T03:30:00Z");
    expect(todayIn("America/Chicago", late)).toBe("2026-12-22");
    expect(todayIn("Asia/Kathmandu", late)).toBe("2026-12-23");
    // A zone the browser does not know falls back to its own day.
    expect(todayIn("Not/AZone", late)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("lists every day of a range", () => {
    expect(eachDay("2026-02-27", "2026-03-01")).toEqual([
      "2026-02-27",
      "2026-02-28",
      "2026-03-01",
    ]);
    expect(eachDay("nope", "2026-03-01")).toEqual([]);
  });

  it("says what is wrong with a custom period", () => {
    const today = "2026-12-22";
    expect(customProblem(undefined, "2026-12-01", today)).toMatch(/Choose/);
    expect(customProblem("2026-12-10", "2026-12-01", today)).toMatch(
      /before the first/,
    );
    expect(customProblem("2026-12-01", "2026-12-23", today)).toMatch(
      /after today/,
    );
    // 366 days are allowed, 367 are not.
    expect(customProblem("2025-12-22", "2026-12-22", today)).toBeUndefined();
    expect(customProblem("2025-12-21", "2026-12-22", today)).toBe(
      "A period can be at most 366 days. This one is 367.",
    );
    expect(customProblem("2026-12-01", "2026-12-01", today)).toBeUndefined();
  });

  it("puts a range and its comparison in words", () => {
    expect(rangeWords("2026-11-23", "2026-12-22")).toBe(
      "November 23 to December 22",
    );
    expect(rangeWords("2025-12-23", "2026-01-05")).toBe(
      "December 23, 2025 to January 5, 2026",
    );
    expect(rangeWords("2026-12-22", "2026-12-22")).toBe("December 22, 2026");
    expect(rangeWords(undefined, "2026-12-22")).toBeUndefined();
    expect(beforeWords("30", "2026-10-24", "2026-11-22")).toBe(
      "vs the 30 days before",
    );
    expect(beforeWords("custom", "2026-10-24", "2026-11-22")).toBe(
      "vs Oct 24 to Nov 22",
    );
    expect(beforeWords("custom", undefined, undefined)).toBeUndefined();
  });

  it("names a refused range, and nothing else", () => {
    const refused = new ApiProblem(
      { code: "REPORT_RANGE_INVALID" },
      new Response(null, { status: 400 }),
    );
    expect(rangeRefused(refused)).toMatch(/at most 366 days/);
    expect(rangeRefused(new Error("offline"))).toBeUndefined();
  });
});

describe("the change from the period before", () => {
  it("is a percent of the server's two totals", () => {
    expect(percentChange("49250.00", "45183.49")).toEqual({
      direction: "up",
      text: "9%",
    });
    expect(percentChange(90, 100)).toEqual({ direction: "down", text: "10%" });
    expect(percentChange(100, 100)?.direction).toBe("same");
  });

  it("is left out when there is nothing to compare with", () => {
    expect(percentChange("10.00", undefined)).toBeUndefined();
    expect(percentChange("10.00", "0.00")).toBeUndefined();
    expect(moneyChange("10.00", undefined, "USD")).toBeUndefined();
    expect(pointsChange(58, undefined)).toBeUndefined();
  });

  it("is money for an average and points for a share", () => {
    expect(moneyChange("28.66", "27.92", "USD")).toEqual({
      direction: "up",
      text: "$0.74",
    });
    expect(moneyChange("20.00", "20.10", "USD")).toEqual({
      direction: "down",
      text: "$0.10",
    });
    expect(pointsChange(58, 54)).toEqual({ direction: "up", text: "4 pts" });
    expect(pointsChange(53, 54)).toEqual({ direction: "down", text: "1 pt" });
  });

  it("works out a share only when there is a whole", () => {
    expect(share(70, 131)).toBe(53);
    expect(share(1, 0)).toBeUndefined();
    expect(share(undefined, 10)).toBeUndefined();
    expect(regulars({ returningGuestOrders: 58, orders: 100 })).toBe(58);
    expect(regulars({ orders: 100 })).toBeUndefined();
  });
});

describe("sales per day", () => {
  const range = { from: "2026-12-20", to: "2026-12-22" };
  const days = [
    { date: "2026-12-21", currency: "USD", orders: 9, foodSales: "180.10" },
    { date: "2026-12-21", currency: "USD", orders: 5, foodSales: "100.20" },
    { date: "2026-12-22", currency: "USD", orders: 2, foodSales: "0.10" },
    { date: "2026-12-22", currency: "USD", orders: 1, foodSales: "0.20" },
    { date: "2026-12-22", currency: "CAD", orders: 4, foodSales: "80.00" },
  ];

  it("adds a day's rows in cents and keeps currencies apart", () => {
    expect(salesPerDay(days, "USD", range)).toEqual([
      { date: "2026-12-20", orders: 0, foodSales: "0.00" },
      { date: "2026-12-21", orders: 14, foodSales: "280.30" },
      { date: "2026-12-22", orders: 3, foodSales: "0.30" },
    ]);
    expect(salesPerDay(days, "CAD", range)[2]).toEqual({
      date: "2026-12-22",
      orders: 4,
      foodSales: "80.00",
    });
  });

  it("has a row for every day when nothing was sent", () => {
    expect(salesPerDay(undefined, "USD", range)).toHaveLength(3);
  });
});

describe("when orders come in", () => {
  it("averages each weekday's hour over that weekday's days", () => {
    const heat = heatOf(
      [
        { weekday: "MONDAY", hour: 12, orders: 8 },
        { weekday: "MONDAY", hour: 14, orders: 2 },
        { weekday: "FRIDAY", hour: 13, orders: 15 },
        { weekday: "SUNDAY", hour: 3, orders: 0 },
      ],
      [
        { weekday: "MONDAY", days: 4 },
        { weekday: "FRIDAY", days: 5 },
      ],
    );
    expect(heat?.hours).toEqual([12, 13, 14]);
    expect(heat?.rows[0]).toEqual({ weekday: "MONDAY", cells: [2, 0, 0.5] });
    expect(heat?.rows[4].cells).toEqual([0, 3, 0]);
    expect(heat?.most).toBe(3);
  });

  it("is left out when no hour had an order", () => {
    expect(heatOf([], [])).toBeUndefined();
    expect(heatOf(undefined, undefined)).toBeUndefined();
  });

  it("shades from none to the busiest", () => {
    expect(heatLevel(0, 10)).toBe(0);
    expect(heatLevel(0.4, 10)).toBe(1);
    expect(heatLevel(5, 10)).toBe(3);
    expect(heatLevel(10, 10)).toBe(5);
  });
});

describe("the CSV", () => {
  it("has a line for each place that orders came from", () => {
    const csv = reportCsv(
      { from: "2026-12-21", to: "2026-12-22" },
      "Downtown",
      [
        {
          currency: "USD",
          byChannel: [
            {
              channel: "GRUBHUB",
              orders: 2,
              sales: "50.00",
              averageOrder: "22.10",
            },
            { channel: "ONE_ADDED_LATER" as never, orders: 1, sales: "9.00" },
          ],
        },
      ],
      [],
    );
    const lines = csv.split("\r\n");
    expect(lines).toContain("Grubhub,2,50.00,22.10");
    expect(lines).toContain("Other,1,9.00,");
  });

  it("has what the screen shows, with the server's amounts", () => {
    const csv = reportCsv(
      { from: "2026-12-21", to: "2026-12-22" },
      "Downtown",
      [
        {
          currency: "USD",
          totals: {
            sales: "2890.75",
            tax: "224.54",
            orders: 131,
            averageOrder: "22.07",
            // As above.
            ...{ deliveryServiceTax: "3.10" },
          },
          previous: { sales: "2610.20", tax: "203.10", orders: 120 },
          byHour: [
            { hour: 12, orders: 7, sales: "150.25" },
            { hour: 3, orders: 0, sales: "0.00" },
          ],
          topByQuantity: [
            {
              name: 'Momo, "steamed"',
              sold: 14,
              foodSales: "175.00",
              shareOfSales: "0.38",
            },
            { name: "=SUM(A1)", sold: 1, foodSales: "1.00" },
            { name: " +1+1", sold: 1, foodSales: "1.00" },
          ],
          byPaymentMethod: [
            { paymentMethod: "ONLINE", orders: 15, sales: "352.50" },
            // The backend sends it before it is in our API file.
            {
              paymentMethod: "CASH_AT_TILL" as never,
              orders: 4,
              sales: "71.20",
            },
            {
              paymentMethod: "UBER_EATS" as never,
              orders: 2,
              sales: "40.10",
            },
            { paymentMethod: "CUSTOM_TENDER", orders: 3, sales: "31.00" },
            { paymentMethod: "ELSEWHERE", orders: 5, sales: "90.00" },
          ],
          // Who was paid, in place of the one sum for all of them.
          byChannel: [
            { channel: "WEBSITE", orders: 15, sales: "352.50" },
            { channel: "DOORDASH", orders: 3, sales: "60.00" },
            { channel: "OTHER_TILL", orders: 2, sales: "30.00" },
          ],
          customTenders: [
            { name: "House voucher", orders: 2, sales: "21.00" },
            { name: "Campus Eats", orders: 1, sales: "10.00" },
          ],
          tillPayments: [
            {
              type: "CARD",
              payments: 2,
              amount: "44.10",
              tips: "4.00",
              refunded: "0.00",
            },
            {
              type: "CUSTOM_TENDER",
              tenderName: "House voucher",
              payments: 2,
              amount: "21.00",
              tips: "0.00",
              refunded: "1.00",
            },
          ],
          discountsByPerson: [
            {
              userId: "u1",
              name: "Asha Rai",
              orders: 3,
              amount: "25.50",
              wholeOrders: "4.00",
              dishes: "12.50",
              freeDishes: 2,
              freeAmount: "9.00",
            },
          ],
        },
      ],
      [{ date: "2026-12-22", currency: "USD", orders: 3, foodSales: "60.30" }],
    );
    const lines = csv.split("\r\n");
    expect(csv).not.toContain("exempt");
    expect(lines).toContain("Uber Eats,2,40.10,");
    // The restaurant's own ways to pay have a line each, and none together.
    expect(lines).toContain("House voucher,2,21.00,");
    expect(lines).toContain("Campus Eats,1,10.00,");
    // And what to compare with the card machine and the drawers.
    expect(lines).toContain("Card,2,44.10,4.00,0.00");
    expect(lines).toContain("House voucher,2,21.00,0.00,1.00");
    // What staff took off, by who did.
    expect(lines).toContain("Asha Rai,3,4.00,12.50,2,9.00,25.50");
    expect(csv).not.toContain("31.00");
    // So do the places that orders were made and paid at.
    expect(lines).toContain("Paid on DoorDash,3,60.00,");
    expect(lines).toContain("Paid at the other till,2,30.00,");
    expect(csv).not.toContain("90.00");
    expect(lines).toContain("Part of it on delivery services' orders,3.10,");
    expect(lines[0]).toBe("Report,2026-12-21 to 2026-12-22,Downtown");
    // Each money column says whether tax and tips are in it. A name with
    // commas is quoted, as CSV asks.
    expect(lines).toContain(
      '"Sales (with tax, tips and fees, before refunds)",2890.75,2610.20',
    );
    expect(
      lines.some((line) =>
        line.startsWith(
          '"Average order (food and drink, before tax and tips)",',
        ),
      ),
    ).toBe(true);
    expect(csv).toContain(
      '"Food and drink (after discounts, before tax, tips and fees)"',
    );
    expect(csv).not.toMatch(/(^|,)Sales(,|\r)/m);
    expect(lines).toContain("Sales tax (before refunds),224.54,203.10");
    expect(lines).toContain("Orders,131,120");
    expect(lines).toContain("2026-12-21,0,0.00");
    expect(lines).toContain("2026-12-22,3,60.30");
    expect(lines).toContain("12 pm,7,150.25");
    expect(lines).not.toContain("3 am,0,0.00");
    // Commas and quotes are escaped, and a formula is defused.
    expect(lines).toContain('"Momo, ""steamed""",14,175.00,0.38');
    expect(lines).toContain("'=SUM(A1),1,1.00,");
    expect(lines).toContain("' +1+1,1,1.00,");
    expect(lines).toContain('"Card, online",15,352.50,');
    expect(lines).toContain("Cash at the till,4,71.20,");
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("keeps one sum for orders paid elsewhere when nothing says where", () => {
    const [row] = waysToPay({
      byPaymentMethod: [{ paymentMethod: "ELSEWHERE", orders: 5 }],
    });
    expect(row).toMatchObject({ name: "Paid elsewhere", orders: 5 });
  });
});

it("lists the orders without sales tax for the accountant", () => {
  const order = {
    orderId: "o1",
    orderNumber: "MAIN-7",
    // Still the day before where the restaurant is.
    placedAt: "2026-12-22T03:30:00Z",
    name: "Lincoln School, PTA",
    number: "E-123456",
    foodSales: "28.00",
    refunded: "0.00",
  };
  const csvOf = (taxExempt: (typeof order)[]) =>
    reportCsv(
      { from: "2026-12-21", to: "2026-12-22" },
      "Downtown",
      [
        {
          currency: "USD",
          totals: { taxExemptSales: "28.00" },
          previous: { taxExemptSales: "0.00" },
          taxExempt,
        },
      ],
      [],
      "America/New_York",
    );
  expect(csvOf([order]).split("\r\n")).toEqual(
    expect.arrayContaining([
      "Food and drink without sales tax (tax exempt buyers),28.00,0.00",
      '2026-12-21,MAIN-7,"Lincoln School, PTA",E-123456,28.00,0.00',
    ]),
  );
  expect(csvOf([order])).not.toContain("Only the newest");
  expect(csvOf(Array(1000).fill(order))).toContain("Only the newest 1,000");
});

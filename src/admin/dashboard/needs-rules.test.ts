import { describe, expect, it } from "vitest";
import type {
  OrderSummaryResponse,
  PrinterResponse,
} from "@/api/generated/model";
import {
  dishesNeed,
  ordersNeed,
  paymentsNeed,
  printerNeed,
} from "./needs-rules";

const now = Date.parse("2027-01-01T20:00:00Z");
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
const order = (
  number: string,
  minutes: number,
  over: OrderSummaryResponse = {},
): OrderSummaryResponse => ({
  id: number,
  orderNumber: number,
  status: "CONFIRMED",
  payment: "PAID",
  placedAt: ago(minutes),
  ...over,
});

describe("orders not started", () => {
  it("leaves out what the kitchen has, what is unpaid and what just came in", () => {
    expect(
      ordersNeed(
        [
          order("1", 9),
          order("2", 40, { status: "PREPARING" }),
          order("3", 40, { payment: "AWAITING_CARD_PAYMENT" }),
          // Placed this morning for tonight.
          order("4", 300, { requestedTime: ago(-120), kitchenAt: ago(-90) }),
        ],
        now,
        undefined,
      ),
    ).toEqual([]);
  });

  it("names the one that waits, and opens it", () => {
    expect(ordersNeed([order("A-1", 12)], now, "loc")).toEqual([
      expect.objectContaining({
        title: "1 order not started",
        line: "#A-1, 12 min ago",
        act: "See order",
        href: "/admin/orders/A-1?location=loc",
      }),
    ]);
  });

  it("counts an order for later from when the kitchen should start", () => {
    const [need] = ordersNeed(
      [order("A-1", 300, { requestedTime: ago(-5), kitchenAt: ago(15) })],
      now,
      undefined,
    );
    expect(need?.line).toBe("#A-1, 15 min ago");
  });

  it("lists several with the longest wait first, and opens the new ones", () => {
    const [need] = ordersNeed(
      [11, 30, 12, 13].map((minutes) => order(`${minutes}`, minutes)),
      now,
      undefined,
    );
    expect(need).toMatchObject({
      title: "4 orders not started",
      line: "#30, #13, #12 and 1 more",
      href: "/admin/orders?show=new",
    });
  });
});

describe("a printer in trouble", () => {
  const place = { id: "loc", name: "Downtown", timeZone: "America/New_York" };
  const need = (printer: PrinterResponse, named = false) =>
    printerNeed([{ role: "KITCHEN", ...printer }], place, now, named)[0];

  it("says nothing of one that works", () => {
    expect(need({ online: true })).toBeUndefined();
    expect(printerNeed([], place, now, false)).toEqual([]);
  });

  it("says since when it is offline, in the restaurant's time", () => {
    expect(need({ online: false, lastSeenAt: ago(220) })).toMatchObject({
      title: "Kitchen printer is offline",
      line: "Since 11:20 AM",
      href: "/admin/settings?location=loc&tab=printers",
    });
    expect(need({ online: false, lastSeenAt: ago(26 * 60) })?.line).toBe(
      "Since Dec 31, 1:00 PM",
    );
  });

  it("says what to do when it was never seen, and where among several", () => {
    expect(need({ online: false })?.line).toBe("Check its power and network");
    expect(
      need({ online: true, problems: ["OUT_OF_PAPER"] }, true),
    ).toMatchObject({
      title: "Kitchen printer is out of paper",
      line: "Downtown",
    });
  });
});

it("counts a dish once, however many locations are out of it", () => {
  const menu = {
    categories: [
      {
        items: [
          { id: "a", name: "Thukpa", available: false },
          { id: "b", name: "Chicken momo", available: true },
        ],
      },
    ],
  };
  expect(
    dishesNeed([
      { menu: undefined, locationId: "one" },
      { menu, locationId: "two" },
      { menu, locationId: "three" },
    ]),
  ).toEqual([
    expect.objectContaining({
      title: "1 dish sold out",
      line: "Thukpa",
      href: "/admin/menu?location=two&view=sold-out",
    }),
  ]);
  expect(dishesNeed([])).toEqual([]);
});

it("keeps to the payments of the locations on screen", () => {
  const flags = [
    { locationId: "one", amount: "186.40", currency: "USD" },
    { locationId: "two", amount: "31.20", currency: "USD" },
  ];
  expect(paymentsNeed(flags, ["one", "two"])[0]).toMatchObject({
    title: "2 payments to check",
    line: "$186.40, $31.20",
  });
  expect(paymentsNeed(flags, ["two"])[0]?.href).toBe(
    "/admin/payments/flagged?location=two",
  );
  expect(paymentsNeed(flags, ["three"])).toEqual([]);
});

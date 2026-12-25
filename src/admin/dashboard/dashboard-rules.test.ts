import { expect, it } from "vitest";
import {
  busyHours,
  comparedWith,
  fulfillmentName,
  hourName,
  rangeOf,
  withOrders,
} from "./dashboard-rules";

const friday = new Date(2026, 11, 25, 13, 0);

it("each period ends today", () => {
  expect(rangeOf("today", friday)).toEqual({
    from: "2026-12-25",
    to: "2026-12-25",
  });
  expect(rangeOf("7", friday)).toEqual({
    from: "2026-12-19",
    to: "2026-12-25",
  });
  expect(rangeOf("30", friday)).toEqual({
    from: "2026-11-26",
    to: "2026-12-25",
  });
});

it("says what the numbers are compared with", () => {
  expect(comparedWith("today", "2026-12-18", "2026-12-18")).toBe(
    "Compared with Fri, Dec 18, the same weekday a week before, up to the same time of day.",
  );
  expect(comparedWith("7", "2026-12-12", "2026-12-18")).toBe(
    "Compared with the 7 days before, Sat, Dec 12 to Fri, Dec 18, up to the same time of day.",
  );
  expect(comparedWith("7", undefined, "2026-12-18")).toBeUndefined();
});

it("keeps currencies apart and drops one with nothing in either period", () => {
  const shown = withOrders([
    { currency: "USD", totals: { orders: 3 }, previous: { orders: 0 } },
    { currency: "CAD", totals: { orders: 0 }, previous: { orders: 2 } },
    { currency: "EUR", totals: { orders: 0 }, previous: {} },
  ]);
  expect(shown.map((one) => one.currency)).toEqual(["USD", "CAD"]);
  expect(withOrders(undefined)).toEqual([]);
});

it("draws only the hours between the first and the last sale", () => {
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    orders: hour === 11 || hour === 19 ? 2 : 0,
  }));
  expect(busyHours(hours).map((hour) => hour.hour)).toEqual([
    11, 12, 13, 14, 15, 16, 17, 18, 19,
  ]);
  expect(busyHours([{ hour: 3, orders: 0 }])).toEqual([]);
  expect(busyHours(undefined)).toEqual([]);
});

it("names hours and ways to get an order", () => {
  expect([0, 6, 12, 23].map(hourName)).toEqual([
    "12 am",
    "6 am",
    "12 pm",
    "11 pm",
  ]);
  expect(hourName(undefined)).toBe("");
  expect(fulfillmentName("PICKUP")).toBe("Pickup");
  expect(fulfillmentName("A_WAY_ADDED_LATER")).toBe("Other");
});

import { expect, it } from "vitest";
import {
  busyHours,
  comparedWith,
  fulfillmentName,
  hourName,
  minutesChange,
  withOrders,
} from "./dashboard-rules";

it("says what the numbers are compared with", () => {
  expect(comparedWith("today", "2026-12-18")).toBe("Compared with last Friday");
  expect(comparedWith("7", "2026-12-12")).toBe(
    "Compared with the 7 days before",
  );
  expect(comparedWith("7", undefined)).toBeUndefined();
});

it("says how the wait moved, as both are shown", () => {
  expect(minutesChange(17.6, 20.2)).toEqual({
    direction: "down",
    text: "2 min",
  });
  expect(minutesChange(18, 17.7)?.direction).toBe("same");
  expect(minutesChange(18, undefined)).toBeUndefined();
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
  expect(fulfillmentName("FOR_HERE")).toBe("For here");
  expect(fulfillmentName("A_WAY_ADDED_LATER")).toBe("Other");
});

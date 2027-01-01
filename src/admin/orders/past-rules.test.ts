import { describe, expect, it } from "vitest";
import { endedAs, itemWords, pastQuery, whenPlaced } from "./past-rules";

const zone = "America/New_York";
// 9:30 PM on December 31 in New York, already January 1 in UTC.
const now = new Date("2027-01-01T02:30:00Z");
const ask = (filters: Record<string, string> = {}, q = "") =>
  pastQuery({ q, filters }, "loc-1", zone, now);

describe("what past orders are asked for", () => {
  it("asks for the last 7 days where the restaurant is, finished orders only", () => {
    expect(ask()).toEqual({
      locationId: "loc-1",
      statuses: ["PICKED_UP", "DELIVERED", "SERVED", "CANCELLED"],
      from: "2026-12-25T05:00:00.000Z",
      size: 25,
    });
  });

  it("counts today as a day, and leaves the start out for any day", () => {
    expect(ask({ days: "1" }).from).toBe("2026-12-31T05:00:00.000Z");
    expect(ask({ days: "all" }).from).toBeUndefined();
  });

  it("takes one status, one kind and a search", () => {
    expect(ask({ status: "CANCELLED", kind: "DELIVERY" }, " asha ")).toEqual(
      expect.objectContaining({
        statuses: ["CANCELLED"],
        fulfillment: "DELIVERY",
        search: "asha",
      }),
    );
  });

  it("does not pass on what the address made up", () => {
    const query = ask({ status: "PENDING", kind: "DRONE", days: "-3" });
    expect(query.statuses).toHaveLength(4);
    expect(query.fulfillment).toBeUndefined();
    expect(query.from).toBeUndefined();
  });

  it("keeps the search as short as the backend takes", () => {
    expect(ask({}, "a".repeat(150)).search).toHaveLength(100);
  });
});

it("says when an order was placed, in the restaurant's own day", () => {
  expect(whenPlaced("2027-01-01T01:42:00Z", zone, now)).toBe("Today, 8:42 PM");
  expect(whenPlaced("2026-12-31T01:20:00Z", zone, now)).toBe(
    "Yesterday, 8:20 PM",
  );
  expect(whenPlaced("2026-12-28T18:10:00Z", zone, now)).toBe(
    "Mon, Dec 28, 1:10 PM",
  );
  expect(whenPlaced("2025-12-28T18:10:00Z", zone, now)).toBe(
    "Sun, Dec 28, 2025, 1:10 PM",
  );
  expect(whenPlaced(undefined, zone, now)).toBe("");
});

it("says how an order ended, money given back first", () => {
  expect(endedAs({ status: "PICKED_UP", payment: "PAID" })).toEqual({
    tone: "ok",
    words: "Picked up",
  });
  expect(
    endedAs({ status: "DELIVERED", payment: "PARTIALLY_REFUNDED" }),
  ).toEqual({ tone: "warn", words: "Partly refunded" });
  expect(endedAs({ status: "CANCELLED", payment: "REFUNDED" })).toEqual({
    tone: "bad",
    words: "Cancelled",
  });
});

it("lists the dishes in one line", () => {
  expect(
    itemWords({
      lines: [
        { quantity: 2, itemName: "Chicken momo" },
        { quantity: 1, itemName: "Masala chiya" },
      ],
    }),
  ).toBe("2 × Chicken momo, 1 × Masala chiya");
  expect(itemWords({})).toBe("");
});

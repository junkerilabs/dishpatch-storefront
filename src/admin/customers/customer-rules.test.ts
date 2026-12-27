import { describe, expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  customerProblem,
  dayWords,
  guestIdOf,
  headline,
  initials,
  orderWords,
  segmentOf,
  segments,
  sinceWords,
  sortOf,
  standing,
} from "./customer-rules";

const chicago = "America/Chicago";
const now = new Date("2026-12-20T18:00:00Z");

describe("the groups and the order", () => {
  it("has the board's five groups, each with its count", () => {
    expect(segments.map(({ label, count }) => [label, count])).toEqual([
      ["All", "all"],
      ["Members", "members"],
      ["New this month", "newThisMonth"],
      ["Regulars", "regulars"],
      ["Not seen in 60 days", "notSeenLately"],
    ]);
  });

  it("reads the group and the order from the address, or the usual ones", () => {
    expect(segmentOf("REGULARS")).toBe("REGULARS");
    expect(segmentOf("nonsense")).toBe("ALL");
    expect(segmentOf(undefined)).toBe("ALL");
    expect(sortOf("SPENT,desc")).toBe("SPENT");
    expect(sortOf("name,asc")).toBe("LAST_ORDER");
  });
});

describe("words", () => {
  it("says how many guests have ordered", () => {
    expect(headline(2318)).toBe("2,318 guests have ordered from you");
    expect(headline(1)).toBe("1 guest has ordered from you");
    expect(headline(0)).toBe("No guest has ordered yet");
    expect(headline(undefined)).toBe("The guests who have ordered from you");
  });

  it("makes initials", () => {
    expect(initials("Noor Aziz")).toBe("NA");
    expect(initials("  asha  ")).toBe("A");
    expect(initials("Jon van Becker")).toBe("JB");
    expect(initials(undefined)).toBe("?");
  });

  it("says a day on the restaurant's clock", () => {
    expect(dayWords("2026-12-20T15:00:00Z", now, chicago)).toBe("Today");
    // 03:00 UTC on the 20th is still the 19th in Chicago.
    expect(dayWords("2026-12-20T03:00:00Z", now, chicago)).toBe("Yesterday");
    expect(dayWords("2026-12-12T18:00:00Z", now, chicago)).toBe("Dec 12");
    expect(dayWords("2025-12-12T18:00:00Z", now, chicago)).toBe("Dec 12, 2025");
    expect(dayWords(undefined, now, chicago)).toBe("");
    expect(sinceWords("2026-03-04T18:00:00Z", chicago)).toBe(
      "Guest since March 2026",
    );
  });

  it("says where a guest stands", () => {
    expect(standing({ loyalty: { points: 310, tier: "Gold" } })).toEqual({
      words: "Gold",
      kind: "tier",
    });
    expect(standing({ userId: "u", loyalty: { points: 0 } }).words).toBe(
      "Member",
    );
    expect(standing({ userId: "u" }).words).toBe("Account");
    expect(standing({}).words).toBe("Guest");
  });

  it("says an order in a line", () => {
    const order = {
      placedAt: "2026-12-16T18:00:00Z",
      fulfillment: "DELIVERY",
      status: "DELIVERED",
      total: "46.90",
    } as const;
    expect(orderWords(order, now, chicago)).toBe("Dec 16 · Delivery");
    expect(orderWords({ ...order, refunded: "5.00" }, now, chicago)).toBe(
      "Dec 16 · Delivery · Part refund",
    );
    expect(orderWords({ ...order, refunded: "46.90" }, now, chicago)).toBe(
      "Dec 16 · Delivery · Refunded",
    );
    expect(
      orderWords(
        { ...order, fulfillment: "PICKUP", status: "PREPARING" },
        now,
        chicago,
      ),
    ).toBe("Dec 16 · Pickup · Being made");
  });

  it("takes only an id as the guest in the address", () => {
    const id = "00000000-0000-4000-8000-000000000901";
    expect(guestIdOf(id)).toBe(id);
    expect(guestIdOf("export")).toBeUndefined();
    expect(guestIdOf("../users/x")).toBeUndefined();
    expect(guestIdOf(undefined)).toBeUndefined();
  });

  it("has words for the backend's refusals", () => {
    const problem = (status: number) =>
      new ApiProblem(
        { code: "X", title: "x", status },
        new Response(null, { status }),
      );
    expect(customerProblem(problem(404))).toMatch(/not among the guests/);
    expect(customerProblem(problem(409))).toMatch(/no active owner/);
    expect(customerProblem(problem(403))).toMatch(/Ask an owner/);
  });
});

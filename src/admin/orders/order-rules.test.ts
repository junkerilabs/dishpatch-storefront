import { describe, expect, it } from "vitest";
import type { OrderSummaryResponse } from "@/api/generated/model";
import {
  ago,
  heldRows,
  nextStep,
  paymentWords,
  sortOpen,
  stageOf,
} from "./order-rules";

const order = (over: Partial<OrderSummaryResponse>): OrderSummaryResponse => ({
  id: "o",
  status: "CONFIRMED",
  fulfillment: "PICKUP",
  payment: "PAID",
  placedAt: "2026-12-25T18:00:00Z",
  ...over,
});

describe("where an order is", () => {
  it("shows an accepted order and one waiting to be accepted both as New", () => {
    expect(stageOf(order({ status: "CONFIRMED" }))).toBe("new");
    expect(stageOf(order({ status: "PENDING" }))).toBe("new");
  });

  it("leaves finished and unknown orders out of the open list", () => {
    for (const status of ["PICKED_UP", "DELIVERED", "CANCELLED"] as const)
      expect(stageOf(order({ status }))).toBeUndefined();
    expect(
      stageOf(order({ status: "SOMETHING_NEW" as never })),
    ).toBeUndefined();
  });
});

describe("the next step", () => {
  it("has no Accept or Decline: a new order starts preparing", () => {
    expect(nextStep(order({ status: "CONFIRMED" }))).toEqual({
      label: "Start preparing",
      to: "PREPARING",
    });
    expect(nextStep(order({ status: "PENDING" }))).toEqual({
      label: "Start preparing",
      to: "PREPARING",
    });
  });

  it("follows pickup to the counter", () => {
    expect(nextStep(order({ status: "PREPARING" }))).toEqual({
      label: "Mark ready",
      to: "READY_FOR_PICKUP",
    });
    expect(nextStep(order({ status: "READY_FOR_PICKUP" }))).toEqual({
      label: "Picked up",
      to: "PICKED_UP",
    });
  });

  it("follows delivery to the door", () => {
    const delivery = { fulfillment: "DELIVERY" } as const;
    expect(nextStep(order({ ...delivery, status: "PREPARING" }))).toEqual({
      label: "Mark ready",
      to: "READY",
    });
    expect(nextStep(order({ ...delivery, status: "READY" }))).toEqual({
      label: "Send out",
      to: "OUT_FOR_DELIVERY",
    });
    expect(
      nextStep(order({ ...delivery, status: "OUT_FOR_DELIVERY" })),
    ).toEqual({ label: "Delivered", to: "DELIVERED" });
  });

  it("offers nothing for an unpaid online order, or a finished one", () => {
    expect(
      nextStep(order({ payment: "AWAITING_CARD_PAYMENT" })),
    ).toBeUndefined();
    expect(nextStep(order({ status: "DELIVERED" }))).toBeUndefined();
  });

  it("lets a cash order go ahead", () => {
    expect(nextStep(order({ payment: "CASH_DUE" }))?.to).toBe("PREPARING");
  });
});

describe("the order of rows", () => {
  it("puts new orders first, then the longest wait", () => {
    const rows = sortOpen([
      order({
        id: "prep-late",
        status: "PREPARING",
        placedAt: "2026-12-25T17:40:00Z",
      }),
      order({ id: "new-recent", placedAt: "2026-12-25T18:05:00Z" }),
      order({ id: "ready", status: "READY", placedAt: "2026-12-25T17:45:00Z" }),
      order({
        id: "new-older",
        status: "PENDING",
        placedAt: "2026-12-25T18:01:00Z",
      }),
      order({ id: "done", status: "DELIVERED" }),
      order({
        id: "prep-early",
        status: "PREPARING",
        placedAt: "2026-12-25T17:30:00Z",
      }),
    ]);
    expect(rows.map((row) => row.id)).toEqual([
      "new-older",
      "new-recent",
      "prep-early",
      "prep-late",
      "ready",
    ]);
  });
});

describe("the words on a row", () => {
  const now = Date.parse("2026-12-25T18:00:00Z");
  it("say how long ago", () => {
    expect(ago("2026-12-25T17:59:40Z", now)).toBe("Just now");
    expect(ago("2026-12-25T17:51:00Z", now)).toBe("9 min ago");
    expect(ago("2026-12-25T16:55:00Z", now)).toBe("1 hr 5 min ago");
    expect(ago("2026-12-25T17:00:00Z", now)).toBe("1 hr ago");
    expect(ago(undefined, now)).toBe("");
  });

  it("say how it is paid", () => {
    expect(paymentWords(order({}))).toBe("Paid");
    expect(paymentWords(order({ payment: "CASH_DUE" }))).toBe("Pay at pickup");
    expect(
      paymentWords(order({ payment: "CASH_DUE", fulfillment: "DELIVERY" })),
    ).toBe("Cash on delivery");
    expect(paymentWords(order({ payment: "AWAITING_CARD_PAYMENT" }))).toBe(
      "Not paid yet",
    );
  });
});

describe("while a finger is on the list", () => {
  it("keeps every row in its place, with its newest details, and counts arrivals", () => {
    const shown = [order({ id: "a" }), order({ id: "b" }), order({ id: "c" })];
    const latest = [
      order({ id: "new" }),
      order({ id: "c", status: "PREPARING" }),
      order({ id: "a" }),
      // "b" was finished by someone else and is no longer open.
    ];
    const held = heldRows(shown, latest);
    expect(held.rows.map((row) => row.id)).toEqual(["a", "b", "c"]);
    expect(held.rows[2].status).toBe("PREPARING");
    expect(held.waiting).toBe(1);
  });
});

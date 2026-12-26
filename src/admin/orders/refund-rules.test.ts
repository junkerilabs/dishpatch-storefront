import { describe, expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  answered,
  RefundKeys,
  reasonText,
  refundable,
  refundBody,
  refundProblem,
  refundStatus,
  typedAmount,
  unitsLeft,
} from "./refund-rules";

const problem = (status: number, code?: string) =>
  new ApiProblem(
    { code, title: "The server's own words" },
    new Response(null, { status }),
  );

describe("what can be refunded", () => {
  it("is a card payment that arrived; cash goes back by hand", () => {
    expect(refundable("PAID")).toBe("card");
    expect(refundable("PARTIALLY_REFUNDED")).toBe("card");
    expect(refundable("CASH_DUE")).toBe("cash");
    expect(refundable("AWAITING_CARD_PAYMENT")).toBe("unpaid");
    expect(refundable("REFUNDED")).toBe("done");
    expect(refundable("A_PAYMENT_ADDED_LATER")).toBe("unknown");
  });

  it("offers each line its quantity less what was already refunded", () => {
    expect(unitsLeft({ quantity: 3, refundedQuantity: 1 })).toBe(2);
    expect(unitsLeft({ quantity: 2 })).toBe(2);
    expect(unitsLeft({ quantity: 1, refundedQuantity: 1 })).toBe(0);
    expect(unitsLeft({ quantity: 1, refundedQuantity: 4 })).toBe(0);
  });
});

describe("the refund request", () => {
  it("reads an amount as typed, in whole cents", () => {
    expect(typedAmount("5")).toBe("5.00");
    expect(typedAmount(" 5.5 ")).toBe("5.50");
    expect(typedAmount("012.34")).toBe("12.34");
    for (const bad of ["", "0", "0.00", "-5", "5.123", "5,50", "abc", "1e3"])
      expect(typedAmount(bad)).toBeUndefined();
  });

  it("is made only when the choice is complete", () => {
    const draft = { units: {}, amount: "" };
    expect(refundBody({ ...draft, kind: "FULL" })).toEqual({ kind: "FULL" });
    expect(refundBody({ ...draft, kind: "ITEMS" })).toBeUndefined();
    expect(refundBody({ ...draft, kind: "AMOUNT" })).toBeUndefined();
    expect(refundBody({ ...draft, kind: "AMOUNT", amount: "4" })).toEqual({
      kind: "AMOUNT",
      amount: "4.00",
    });
    expect(
      refundBody({ kind: "ITEMS", amount: "9", units: { b: 2, a: 1, c: 0 } }),
    ).toEqual({
      kind: "ITEMS",
      items: [
        { lineId: "a", units: 1 },
        { lineId: "b", units: 2 },
      ],
    });
  });

  it("carries the reason picked and the note", () => {
    expect(reasonText("Wrong item", "")).toBe("Wrong item");
    expect(reasonText("Wrong item", " sent pork ")).toBe(
      "Wrong item: sent pork",
    );
    expect(reasonText("Other", "x".repeat(600))).toHaveLength(500);
  });
});

describe("one refund per press", () => {
  const body = { kind: "AMOUNT", amount: "5.00", reason: "Other" } as const;

  it("sends the same key when the same refund is asked for again", () => {
    const keys = new RefundKeys();
    const first = keys.keyFor(body);
    expect(keys.keyFor({ ...body })).toBe(first);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("uses another key for another refund", () => {
    const keys = new RefundKeys();
    const first = keys.keyFor(body);
    expect(keys.keyFor({ ...body, amount: "6.00" })).not.toBe(first);
    expect(keys.keyFor({ kind: "FULL", reason: "Other" })).not.toBe(first);
    expect(
      keys.keyFor({
        kind: "ITEMS",
        items: [{ lineId: "a", units: 1 }],
        reason: "Other",
      }),
    ).not.toBe(
      keys.keyFor({
        kind: "ITEMS",
        items: [{ lineId: "a", units: 2 }],
        reason: "Other",
      }),
    );
  });

  it("starts a new refund once the backend has answered", () => {
    const keys = new RefundKeys();
    const first = keys.keyFor(body);
    keys.settle(body);
    expect(keys.keyFor(body)).not.toBe(first);
  });

  it("counts only a real answer as an answer", () => {
    expect(answered(problem(422, "REFUND_EXCEEDS_REMAINING"))).toBe(true);
    expect(answered(problem(403, "REFUND_NEEDS_OWNER"))).toBe(true);
    expect(answered(problem(502, "PAYMENT_PROVIDER_FAILED"))).toBe(false);
    expect(answered(new TypeError("Failed to fetch"))).toBe(false);
  });
});

describe("words", () => {
  it("explains each refusal by its code, never with the server's text", () => {
    for (const code of [
      "REFUND_NEEDS_OWNER",
      "REFUND_NOT_REFUNDABLE",
      "REFUND_EXCEEDS_REMAINING",
      "REFUND_ALREADY_REFUNDED",
      "REFUND_MORE_THAN_LEFT",
      "REFUND_NOTHING_LEFT",
      "REFUND_NOT_ON_ORDER",
      "REFUND_NOTHING_SELECTED",
      "REFUND_NOT_WHOLE_CENTS",
      "REFUND_NOT_WHOLE_UNITS",
    ]) {
      const text = refundProblem(problem(422, code));
      expect(text).not.toContain("The server's own words");
      expect(text.length).toBeGreaterThan(20);
    }
    expect(refundProblem(problem(403, "REFUND_NEEDS_OWNER"))).toContain(
      "Ask an owner",
    );
    expect(refundProblem(problem(403))).toBe("Your role does not allow this.");
  });

  it("names a refund's state", () => {
    expect(refundStatus({ status: "SUCCEEDED" }).words).toBe("Refunded");
    expect(refundStatus({ status: "PENDING" }).words).toBe("Pending");
    expect(refundStatus({ status: "FAILED" })).toEqual({
      words: "Failed",
      tone: "bad",
    });
  });
});

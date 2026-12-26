import { beforeEach, describe, expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  answered,
  readDoubt,
  reasonText,
  refundable,
  refundBody,
  refundProblem,
  refundStatus,
  saveDoubt,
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

describe("a refund in doubt", () => {
  const doubt = {
    request: { kind: "AMOUNT", amount: "5.00", reason: "Other" } as const,
    key: "3f0c1a52-7b0e-4c1e-9a55-0d2f6f1b2c33",
    sum: "$5.00",
    at: 1_700_000_000_000,
  };
  beforeEach(() => sessionStorage.clear());

  it("is kept exactly as sent, with its key, for each order apart", () => {
    saveDoubt("o1", doubt);
    expect(readDoubt("o1")).toEqual(doubt);
    expect(readDoubt("o2")).toBeUndefined();
  });

  it("is gone once it is settled", () => {
    saveDoubt("o1", doubt);
    saveDoubt("o1", undefined);
    expect(readDoubt("o1")).toBeUndefined();
  });

  it("is not made up from something unreadable", () => {
    sessionStorage.setItem("dp-refund-in-doubt:o1", "{not json");
    expect(readDoubt("o1")).toBeUndefined();
    sessionStorage.setItem("dp-refund-in-doubt:o1", '{"key":"k"}');
    expect(readDoubt("o1")).toBeUndefined();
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

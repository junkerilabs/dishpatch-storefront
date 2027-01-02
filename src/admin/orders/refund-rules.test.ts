import { beforeEach, describe, expect, it } from "vitest";
import { ApiProblem, NotSent } from "@/api/http";
import {
  doubtExpired,
  provesNotMade,
  readDoubt,
  readOthersDoubt,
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
    const by = (payment: string) =>
      refundable({ payment } as Parameters<typeof refundable>[0]);
    expect(by("PAID")).toBe("card");
    expect(by("PARTIALLY_REFUNDED")).toBe("card");
    expect(by("CASH_DUE")).toBe("cash");
    expect(by("AWAITING_CARD_PAYMENT")).toBe("unpaid");
    expect(by("REFUNDED")).toBe("done");
    expect(by("A_PAYMENT_ADDED_LATER")).toBe("unknown");
  });

  it.each(["CASH_ON_PICKUP", "CASH_ON_DELIVERY"] as const)(
    "never offers a card refund on an order paid by %s, before or after it is handed over",
    (paymentMethod) => {
      expect(refundable({ payment: "CASH_DUE", paymentMethod })).toBe("cash");
      expect(refundable({ payment: "PAID", paymentMethod })).toBe("cash");
    },
  );

  it("sends an order paid at the POS back to the POS, whatever went back", () => {
    for (const payment of ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"] as const)
      expect(refundable({ payment, paymentMethod: "CASH_AT_TILL" })).toBe(
        "till",
      );
  });

  it("sends an order paid elsewhere back there, once it was paid", () => {
    const paymentMethod = "ELSEWHERE";
    expect(refundable({ payment: "PAID", paymentMethod })).toBe("elsewhere");
    expect(refundable({ payment: "CASH_DUE", paymentMethod })).toBe("unpaid");
  });

  it("offers no card refund for a way of paying it does not know", () => {
    for (const payment of ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"] as const)
      expect(refundable({ payment, paymentMethod: "A_WAY_ADDED_LATER" })).toBe(
        "unknown",
      );
  });

  it("refunds a card order as before, paid or partly refunded", () => {
    expect(refundable({ payment: "PAID", paymentMethod: "ONLINE" })).toBe(
      "card",
    );
    expect(
      refundable({ payment: "PARTIALLY_REFUNDED", paymentMethod: "ONLINE" }),
    ).toBe("card");
    expect(refundable({ payment: "REFUNDED", paymentMethod: "ONLINE" })).toBe(
      "done",
    );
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
    firstSentAt: Date.now() - 9000,
    at: Date.now() - 5000,
    by: "me",
  };
  beforeEach(() => sessionStorage.clear());

  it("is kept exactly as sent, with its key, for each order and person apart", () => {
    saveDoubt("o1", "me", doubt);
    expect(readDoubt("o1", "me")).toEqual(doubt);
    expect(readDoubt("o2", "me")).toBeUndefined();
    expect(readDoubt("o1", "you")).toBeUndefined();
  });

  it("is gone once it is settled", () => {
    saveDoubt("o1", "me", doubt);
    saveDoubt("o1", "me", undefined);
    expect(readDoubt("o1", "me")).toBeUndefined();
  });

  it("of one person is never replaced or cleared by another's", () => {
    const yours = { ...doubt, by: "you", key: "another-key", sum: "$7.00" };
    saveDoubt("o1", "me", doubt);
    saveDoubt("o1", "you", yours);
    expect(readDoubt("o1", "me")).toEqual(doubt);
    expect(readOthersDoubt("o1", "me")).toEqual(yours);
    expect(readOthersDoubt("o1", "you")).toEqual(doubt);
    saveDoubt("o1", "me", undefined);
    expect(readDoubt("o1", "you")).toEqual(yours);
    expect(readOthersDoubt("o1", "you")).toBeUndefined();
    expect(readOthersDoubt("o2", "me")).toBeUndefined();
  });

  it("is not made up from something unreadable, or taken from another's name", () => {
    sessionStorage.setItem("dp-refund-in-doubt:o1:me", "{not json");
    expect(readDoubt("o1", "me")).toBeUndefined();
    sessionStorage.setItem("dp-refund-in-doubt:o1:me", '{"key":"k"}');
    expect(readDoubt("o1", "me")).toBeUndefined();
    sessionStorage.setItem(
      "dp-refund-in-doubt:o1:me",
      JSON.stringify({ ...doubt, by: "you" }),
    );
    expect(readDoubt("o1", "me")).toBeUndefined();
  });

  it("is too old to send a day after it was first sent, however often it was sent again, and is still in doubt", () => {
    const old = {
      ...doubt,
      firstSentAt: Date.now() - 25 * 3600_000,
      at: Date.now() - 1000,
    };
    expect(doubtExpired(old)).toBe(true);
    expect(doubtExpired(doubt)).toBe(false);
    saveDoubt("o1", "me", old);
    expect(readDoubt("o1", "me")).toEqual(old);
    expect(readOthersDoubt("o1", "you")).toEqual(old);
  });

  it("ends only when the backend's refund rules say no", () => {
    expect(provesNotMade(problem(422, "REFUND_EXCEEDS_REMAINING"))).toBe(true);
    expect(provesNotMade(problem(403, "REFUND_NEEDS_OWNER"))).toBe(true);
    expect(provesNotMade(problem(400, "VALIDATION_FAILED"))).toBe(true);
    // None of these says whether the first try made the refund.
    for (const [status, code] of [
      [401, "UNAUTHENTICATED"],
      [403, "FORBIDDEN"],
      [408, undefined],
      [409, "CONFLICT"],
      [425, undefined],
      [429, "RATE_LIMITED"],
      [502, "PAYMENT_PROVIDER_FAILED"],
      [500, "REFUND_SOMETHING"],
    ] as const)
      expect(provesNotMade(problem(status, code))).toBe(false);
    expect(provesNotMade(new TypeError("Failed to fetch"))).toBe(false);
    // An operator closed the question first: that try never left (DS-106).
    expect(provesNotMade(new NotSent())).toBe(true);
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
    expect(
      refundStatus({ status: "SUCCEEDED", kind: "DIFFERENCE" }).words,
    ).toBe("Difference refunded");
    expect(refundStatus({ status: "PENDING" }).words).toBe("Pending");
    expect(refundStatus({ status: "FAILED" })).toEqual({
      words: "Failed",
      tone: "bad",
    });
  });
});

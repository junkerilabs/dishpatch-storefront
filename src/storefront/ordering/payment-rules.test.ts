import { expect, test } from "vitest";
import { paymentRefusal, phaseOf } from "./payment-rules";

test("each status the backend reports has a place on the page", () => {
  expect(phaseOf("SUCCEEDED")).toBe("paid");
  expect(phaseOf("REQUIRES_CAPTURE")).toBe("paid");
  expect(phaseOf("PROCESSING")).toBe("processing");
  expect(phaseOf("REQUIRES_ACTION")).toBe("bank");
  expect(phaseOf("REQUIRES_PAYMENT_METHOD")).toBe("pay");
  expect(phaseOf("REQUIRES_CONFIRMATION")).toBe("pay");
  expect(phaseOf("CANCELED")).toBe("pay");
  // Stripe.js reports in lower case.
  expect(phaseOf("succeeded")).toBe("paid");
  // A status added later never reads as paid.
  expect(phaseOf("A_STATUS_ADDED_LATER")).toBe("pay");
  expect(phaseOf(undefined)).toBe("pay");
});

test("a refusal never asks for a second payment by mistake", () => {
  expect(paymentRefusal({ code: "ORDER_ALREADY_PAID", status: 409 })).toEqual({
    phase: "paid",
  });
  expect(paymentRefusal({ code: "PAYMENT_IN_PROGRESS", status: 409 })).toEqual({
    phase: "processing",
  });
  expect(
    paymentRefusal({ code: "PAYMENT_CARD_REFUSED", status: 422 }).message,
  ).toMatch(/nothing was charged/);
  expect(
    paymentRefusal({ code: "PAYMENT_PROVIDER_FAILED", status: 502 }).message,
  ).toMatch(/not be charged twice/);
  expect(paymentRefusal({ code: undefined, status: 0 }).phase).toBeUndefined();
});

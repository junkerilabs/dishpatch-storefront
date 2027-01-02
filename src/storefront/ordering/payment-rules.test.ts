import { expect, test } from "vitest";
import {
  cardSetupOf,
  creditTotal,
  minorUnits,
  nothingCharged,
  noWayToPay,
  ordersOff,
  paymentChoices,
  paymentRefusal,
  phaseOf,
} from "./payment-rules";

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
  ).toMatch(/weren't charged/);
  expect(
    paymentRefusal({ code: "PAYMENT_PROVIDER_FAILED", status: 502 }).message,
  ).toMatch(/won't be charged twice/);
  expect(paymentRefusal({ code: undefined, status: 0 }).phase).toBeUndefined();
});

test("cash shows only where the location takes it for this kind of order", () => {
  const values = (...asked: Parameters<typeof paymentChoices>) =>
    paymentChoices(...asked).map((choice) => choice.value);
  const all = { online: true, cashOnPickup: true, cashOnDelivery: true };
  expect(values(all, "PICKUP")).toEqual(["ONLINE", "CASH_ON_PICKUP"]);
  expect(values(all, "DELIVERY")).toEqual(["ONLINE", "CASH_ON_DELIVERY"]);
  expect(values({ online: true, cashOnDelivery: true }, "PICKUP")).toEqual([
    "ONLINE",
  ]);
  expect(values({ cashOnPickup: true }, "DELIVERY")).toEqual([]);
  expect(values({ cashOnDelivery: true }, "DELIVERY")).toEqual([
    "CASH_ON_DELIVERY",
  ]);
  expect(values(undefined, "PICKUP")).toEqual([]);
});

test("a refused card is marked as declined, other refusals are not", () => {
  expect(
    paymentRefusal({ code: "PAYMENT_CARD_REFUSED", status: 422 }).declined,
  ).toBe(true);
  expect(
    paymentRefusal({ code: "PAYMENT_PROVIDER_FAILED", status: 502 }).declined,
  ).toBeUndefined();
});

test("the card setup is read only when the backend sends it whole", () => {
  expect(cardSetupOf(undefined)).toBeUndefined();
  expect(cardSetupOf({})).toBeUndefined();
  expect(cardSetupOf({ cardPayment: {} })).toBeUndefined();
  expect(cardSetupOf({ cardPayment: { publishableKey: "" } })).toBeUndefined();
  expect(
    cardSetupOf({
      cardPayment: { publishableKey: "pk_test_1", stripeAccount: "acct_1" },
    }),
  ).toEqual({ publishableKey: "pk_test_1", stripeAccount: "acct_1" });
  expect(
    cardSetupOf({
      cardPayment: {
        publishableKey: "pk_test_1",
        stripeAccount: "acct_1",
        allowedPaymentMethodTypes: ["card"],
      },
    }),
  ).toEqual({
    publishableKey: "pk_test_1",
    stripeAccount: "acct_1",
    allowedPaymentMethodTypes: ["card"],
  });
  // An empty list is the same as none: Stripe then offers what it can.
  expect(
    cardSetupOf({
      cardPayment: {
        publishableKey: "pk_test_1",
        allowedPaymentMethodTypes: [],
      },
    }),
  ).toEqual({ publishableKey: "pk_test_1" });
});

test("the server's amount is given to Stripe in the currency's smallest unit", () => {
  expect(minorUnits("13.53", "USD")).toBe(1353);
  expect(minorUnits("13.5", "USD")).toBe(1350);
  expect(minorUnits("13", "USD")).toBe(1300);
  expect(minorUnits("0.07", "USD")).toBe(7);
  expect(minorUnits("0.00", "USD")).toBe(0);
  expect(minorUnits("1299.99", "usd")).toBe(129999);
  // No decimals in yen, three in Kuwaiti dinar.
  expect(minorUnits("1350", "JPY")).toBe(1350);
  expect(minorUnits("13.500", "KWD")).toBe(13500);
  expect(minorUnits("13.00", "JPY")).toBe(13);
  expect(minorUnits("13.50", "JPY")).toBeUndefined();
  // Not an amount this page can pass on.
  expect(minorUnits("13.535", "USD")).toBeUndefined();
  expect(minorUnits("-1.00", "USD")).toBeUndefined();
  expect(minorUnits("abc", "USD")).toBeUndefined();
  expect(minorUnits(undefined, "USD")).toBeUndefined();
  expect(minorUnits("13.53", undefined)).toBeUndefined();
  expect(minorUnits("13.53", "not a currency")).toBeUndefined();
});

test("the card choice points to the next step only when the card is entered there", () => {
  const takes = { online: true };
  expect(paymentChoices(takes, "PICKUP")[0]?.detail).toMatch(/next step/);
  expect(paymentChoices(takes, "PICKUP", true)[0]?.detail).toBe("");
});

test("a location with no way to pay for any order it offers takes no orders", () => {
  const none = { online: false, cashOnPickup: false, cashOnDelivery: false };
  expect(noWayToPay({ paymentMethods: none })).toBe(true);
  expect(noWayToPay({ paymentMethods: {} })).toBe(true);
  expect(noWayToPay({})).toBe(true);
  expect(noWayToPay({ paymentMethods: none, acceptsDelivery: true })).toBe(
    true,
  );
  // Cash at the door only, and the location does not deliver.
  expect(
    noWayToPay({
      paymentMethods: { cashOnDelivery: true },
      acceptsPickup: true,
      acceptsDelivery: false,
    }),
  ).toBe(true);
});

test("one way to pay for one kind of order is enough", () => {
  expect(noWayToPay({ paymentMethods: { online: true } })).toBe(false);
  expect(noWayToPay({ paymentMethods: { cashOnPickup: true } })).toBe(false);
  expect(
    noWayToPay({
      paymentMethods: { cashOnDelivery: true },
      acceptsDelivery: true,
    }),
  ).toBe(false);
  expect(
    noWayToPay({
      paymentMethods: { cashOnDelivery: true },
      acceptsPickup: false,
      acceptsDelivery: true,
    }),
  ).toBe(false);
  // A location that is not known yet: nothing is said about it.
  expect(noWayToPay(undefined)).toBe(false);
});

test("knows a location nobody can order from, now or for later", () => {
  const paymentMethods = { cashOnPickup: true };
  // Not known, open, and closed with a next opening: orders can be placed.
  expect(ordersOff(undefined)).toBe(false);
  expect(ordersOff({ paymentMethods })).toBe(false);
  expect(ordersOff({ paymentMethods, openNow: true })).toBe(false);
  expect(
    ordersOff({
      paymentMethods,
      openNow: false,
      nextOpening: "2026-12-30T15:00:00Z",
    }),
  ).toBe(false);
  // No way to pay, or online orders switched off: the backend then names no
  // next opening.
  expect(ordersOff({ paymentMethods: {}, openNow: true })).toBe(true);
  expect(ordersOff({ paymentMethods, openNow: false })).toBe(true);
});

test("what a credit card pays is the server's total and surcharge, to the cent", () => {
  expect(creditTotal("13.50", "0.41", "USD")).toEqual({
    amount: "13.91",
    currency: "USD",
    units: 1391,
    surchargeUnits: 41,
  });
  // A credit card tried before left its surcharge in the order's total.
  expect(creditTotal("13.91", "0.41", "USD", "0.41")?.amount).toBe("13.91");
  expect(creditTotal("0.10", "0.05", "USD")?.amount).toBe("0.15");
  expect(creditTotal("1200", "36", "JPY")?.amount).toBe("1236");
  for (const none of [undefined, "", "0.00", "-0.41"])
    expect(creditTotal("13.50", none, "USD"), none).toBeUndefined();
  expect(creditTotal(undefined, "0.41", "USD")).toBeUndefined();
  expect(creditTotal("13.50", "0.41", undefined)).toBeUndefined();
});

test("only a clear refusal means that nothing was charged", () => {
  expect(nothingCharged({ type: "card_error" })).toBe(true);
  expect(nothingCharged({ type: "validation_error" })).toBe(true);
  expect(
    nothingCharged({
      type: "invalid_request_error",
      code: "payment_intent_authentication_failure",
    }),
  ).toBe(true);
  for (const type of ["api_connection_error", "api_error", undefined])
    expect(nothingCharged({ type }), type).toBe(false);
  expect(
    nothingCharged({
      type: "invalid_request_error",
      code: "payment_intent_unexpected_state",
    }),
  ).toBe(false);
});

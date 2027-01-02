import type {
  Location,
  PaymentMethods,
  PaymentResponseStatus,
} from "@/api/generated/model";
import type { ApiProblem } from "@/api/http";

/** Where a card payment stands, as the page shows it. */
export type PaymentPhase = "pay" | "bank" | "processing" | "paid";

/**
 * What to show for the status the backend reports. The page never decides
 * that an order is paid: it only repeats what the backend said.
 */
export function phaseOf(
  status: PaymentResponseStatus | string | undefined,
): PaymentPhase {
  switch (status?.toUpperCase()) {
    case "SUCCEEDED":
    case "REQUIRES_CAPTURE":
      return "paid";
    case "PROCESSING":
      return "processing";
    case "REQUIRES_ACTION":
      return "bank";
    default:
      // Nothing entered yet, a canceled try, or a status added later.
      return "pay";
  }
}

/**
 * Whether what Stripe's script reported means for sure that no money moved: a
 * refused card, a field left wrong, or a bank check that failed. Any other
 * failure, such as a lost connection, can come after the charge.
 */
export const nothingCharged = (error: { type?: string; code?: string }) =>
  error.type === "card_error" ||
  error.type === "validation_error" ||
  error.code === "payment_intent_authentication_failure";

export type PaymentRefusal = {
  phase?: PaymentPhase;
  message?: string;
  /** The card itself was turned down: nothing was charged. */
  declined?: boolean;
};

/** What a refused payment call means for the guest. */
export function paymentRefusal(
  problem: Pick<ApiProblem, "code" | "status">,
): PaymentRefusal {
  switch (problem.code) {
    case "ORDER_ALREADY_PAID":
      return { phase: "paid" };
    case "PAYMENT_IN_PROGRESS":
      return { phase: "processing" };
    case "PAYMENT_CARD_REFUSED":
      return {
        declined: true,
        message:
          "You weren't charged. Check the card details, or try another card.",
      };
    case "PAYMENT_NOT_NEEDED":
      return {
        message:
          "This order can't be paid by card anymore. Call the restaurant for help.",
      };
    case "PAYMENTS_NOT_CONFIGURED":
      return {
        message:
          "This location can't take card payments right now. Please call the restaurant.",
      };
    case "ORDER_NOT_FOUND":
      return { message: "Order not found. Call the restaurant for help." };
    case "RATE_LIMITED":
      return {
        message: "Too many attempts. Wait a moment, then try again.",
      };
    default:
      return {
        message:
          "Your payment couldn't be confirmed. Try again in a moment. You won't be charged twice.",
      };
  }
}

export type PaymentChoice = {
  value: "ONLINE" | "CASH_ON_PICKUP" | "CASH_ON_DELIVERY";
  label: string;
  /**
   * One line under the name, saying when and how the money changes hands.
   * Empty when the choice needs none.
   */
  detail: string;
};

/**
 * The ways to pay this order: what the location takes, and for cash, only
 * the kind that fits how the order reaches the guest.
 */
export function paymentChoices(
  takes: PaymentMethods | undefined,
  fulfillment: "PICKUP" | "DELIVERY",
  /** The card form is on the checkout page itself. */
  cardFormHere = false,
): PaymentChoice[] {
  const choices: PaymentChoice[] = [];
  if (takes?.online)
    choices.push({
      value: "ONLINE",
      label: "Credit or debit card",
      // With the card form under the choice, the board has the name alone.
      detail: cardFormHere
        ? ""
        : "Pay on the next step. Apple Pay and Google Pay on supported devices.",
    });
  if (fulfillment === "PICKUP" && takes?.cashOnPickup)
    choices.push({
      value: "CASH_ON_PICKUP",
      label: "Pay at pickup",
      detail: "Pay at the counter when you collect",
    });
  if (fulfillment === "DELIVERY" && takes?.cashOnDelivery)
    choices.push({
      value: "CASH_ON_DELIVERY",
      label: "Cash on delivery",
      detail: "Pay when your order arrives",
    });
  return choices;
}

/**
 * The location takes no payment for any kind of order it offers, so nothing
 * can be ordered online. False while the location is not known: the pages
 * then say nothing they cannot be sure of.
 */
export function noWayToPay(
  location:
    | Pick<Location, "paymentMethods" | "acceptsPickup" | "acceptsDelivery">
    | undefined,
): boolean {
  if (!location) return false;
  // The same reading of the two switches as checkout's.
  const kinds = [
    ...(location.acceptsPickup !== false ? (["PICKUP"] as const) : []),
    ...(location.acceptsDelivery === true ? (["DELIVERY"] as const) : []),
  ];
  return (kinds.length > 0 ? kinds : (["PICKUP", "DELIVERY"] as const)).every(
    (kind) => paymentChoices(location.paymentMethods, kind).length === 0,
  );
}

/**
 * No order can be placed at the location, for now or for later: it takes no
 * payment, or it is closed and names no next opening. The backend leaves that
 * out when online orders are switched off, and when the location does not open
 * in the next month. A location that is closed or paused names its opening.
 */
export const ordersOff = (
  location:
    | (Parameters<typeof noWayToPay>[0] &
        Pick<Location, "openNow" | "nextOpening">)
    | undefined,
): boolean =>
  noWayToPay(location) ||
  (location?.openNow === false && !location.nextOpening);

/**
 * What Stripe's card form needs before an order exists: the platform's
 * public key and the restaurant's own Stripe account. Both are public values.
 */
export type CardSetup = {
  publishableKey: string;
  stripeAccount?: string;
  /** Given only when the payment will take cards alone. */
  allowedPaymentMethodTypes?: string[];
};

/**
 * The location's `cardPayment` (KAN-338). The backend leaves it out when the
 * location takes no online payment, and an older backend does not have it:
 * then the card is asked for after the order is placed, as before.
 */
export function cardSetupOf(
  location: Pick<Location, "cardPayment"> | undefined,
): CardSetup | undefined {
  const setup = location?.cardPayment;
  if (!setup?.publishableKey) return undefined;
  const types = setup.allowedPaymentMethodTypes;
  return {
    publishableKey: setup.publishableKey,
    ...(setup.stripeAccount ? { stripeAccount: setup.stripeAccount } : {}),
    ...(types && types.length > 0 ? { allowedPaymentMethodTypes: types } : {}),
  };
}

/** How many decimal places a currency has: 2 for USD, none for JPY. */
export function currencyPlaces(currency: string): number | undefined {
  try {
    return (
      new Intl.NumberFormat("en", {
        style: "currency",
        currency,
      }).resolvedOptions().maximumFractionDigits ?? 2
    );
  } catch {
    return undefined;
  }
}

/**
 * The server's amount in the currency's smallest unit, as Stripe's form asks
 * for it: "13.53" in USD is 1353. The digits are moved, not calculated, so
 * the amount stays exactly the server's. Undefined when it cannot be read.
 */
export function minorUnits(
  amount: string | undefined,
  currency: string | undefined,
): number | undefined {
  const read = /^(\d+)(?:\.(\d+))?$/.exec(amount?.trim() ?? "");
  if (!read || !currency) return undefined;
  const places = currencyPlaces(currency);
  if (places === undefined) return undefined;
  const fraction = read[2] ?? "";
  // More places than the currency has, such as 1.005 USD, is not an amount.
  if (fraction.length > places && /[1-9]/.test(fraction.slice(places)))
    return undefined;
  const units = Number(
    `${read[1]}${fraction.slice(0, places).padEnd(places, "0")}`,
  );
  return Number.isSafeInteger(units) ? units : undefined;
}

/** What a credit card is charged, where the restaurant adds a surcharge. */
export type CreditTotal = {
  amount: string;
  currency: string;
  /** The same in the currency's smallest unit. */
  units: number;
  /** The part of it that is the surcharge, in the same unit. */
  surchargeUnits: number;
};

/**
 * The server's total with the server's surcharge on it, which is what it
 * charges a credit card. Both are whole numbers of the currency's smallest
 * unit here, so nothing is rounded. Nothing where no surcharge is added.
 * `tried` is the surcharge of a credit card tried before, which the total of
 * an unpaid order then still has in it.
 */
export function creditTotal(
  total: string | undefined,
  surcharge: string | undefined,
  currency: string | undefined,
  tried = "0",
): CreditTotal | undefined {
  const all = minorUnits(total, currency);
  const surchargeUnits = minorUnits(surcharge, currency);
  const base = all && all - (minorUnits(tried, currency) ?? 0);
  if (!currency || !base || !surchargeUnits) return undefined;
  const units = base + surchargeUnits;
  const places = currencyPlaces(currency) ?? 0;
  const digits = String(units).padStart(places + 1, "0");
  const whole = digits.slice(0, digits.length - places);
  return {
    amount: places ? `${whole}.${digits.slice(-places)}` : whole,
    currency,
    units,
    surchargeUnits,
  };
}

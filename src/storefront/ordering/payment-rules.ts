import type {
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
      // Nothing entered yet, a cancelled try, or a status added later.
      return "pay";
  }
}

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
          "Your card was not accepted, and nothing was charged. Check the details, or try another card.",
      };
    case "PAYMENT_NOT_NEEDED":
      return {
        message:
          "This order no longer takes a card payment. Please call the restaurant if you need help.",
      };
    case "PAYMENTS_NOT_CONFIGURED":
      return {
        message:
          "This location cannot take card payments right now. Please call the restaurant.",
      };
    case "ORDER_NOT_FOUND":
      return { message: "We could not find this order any more." };
    case "RATE_LIMITED":
      return {
        message: "Too many tries. Please wait a moment, then try again.",
      };
    default:
      return {
        message:
          "We could not confirm the payment just now. Please try again in a moment. You will not be charged twice.",
      };
  }
}

export type PaymentChoice = {
  value: "ONLINE" | "CASH_ON_PICKUP" | "CASH_ON_DELIVERY";
  label: string;
  /** One line under the name, saying when and how the money changes hands. */
  detail: string;
};

/**
 * The ways to pay this order: what the location takes, and for cash, only
 * the kind that fits how the order reaches the guest.
 */
export function paymentChoices(
  takes: PaymentMethods | undefined,
  fulfillment: "PICKUP" | "DELIVERY",
): PaymentChoice[] {
  const choices: PaymentChoice[] = [];
  if (takes?.online)
    choices.push({
      value: "ONLINE",
      label: "Credit or debit card",
      detail:
        "Apple Pay and Google Pay too, where your device has them. You enter the details on the next step.",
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

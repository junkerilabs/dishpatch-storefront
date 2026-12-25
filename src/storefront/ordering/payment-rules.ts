import type { PaymentResponseStatus } from "@/api/generated/model";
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

export type PaymentRefusal = { phase?: PaymentPhase; message?: string };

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

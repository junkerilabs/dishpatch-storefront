import type { GiftCardOfferResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatMoney } from "@/lib/money";
import { minorUnits } from "@/storefront/ordering/payment-rules";
import { fieldWords } from "@/storefront/phone";

/** What a location's website sells: amounts between two, in one currency. */
export type GiftCardOffer = { currency: string; least: string; most: string };

export const offerOf = (
  offer: GiftCardOfferResponse | undefined,
): GiftCardOffer | undefined =>
  offer?.sold && offer.currency && offer.least && offer.most
    ? { currency: offer.currency, least: offer.least, most: offer.most }
    : undefined;

/** The amounts on buttons, as far as the restaurant sells them. */
export const usualAmounts = (offer: GiftCardOffer) =>
  ["25.00", "50.00", "100.00"].filter((amount) => sells(offer, amount));

function sells({ currency, least, most }: GiftCardOffer, amount: string) {
  const [asked, from, to] = [amount, least, most].map((one) =>
    minorUnits(one, currency),
  );
  return (
    asked !== undefined &&
    from !== undefined &&
    to !== undefined &&
    asked >= from &&
    asked <= to
  );
}

/** An amount as a guest types it: "$40", "40" or "40.5". */
export function readAmount(
  offer: GiftCardOffer,
  typed: string,
): { amount: string } | { problem: string } {
  const read = /^\$?\s*(\d{1,5})(?:\.(\d{0,2}))?$/.exec(typed.trim());
  const amount = read && `${read[1]}.${(read[2] ?? "").padEnd(2, "0")}`;
  if (amount && sells(offer, amount)) return { amount };
  const { currency, least, most } = offer;
  return {
    problem: `Enter an amount from ${formatMoney({ amount: least, currency })} to ${formatMoney({ amount: most, currency })}.`,
  };
}

/** A code as it is read and typed: groups of four. */
export const codeAsTyped = (typed: string) =>
  typed
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 16)
    .replace(/(.{4})(?=.)/g, "$1-");

export type GiftCardProblem = { text: string; field?: string };

/** What a refused answer means for the guest. What they typed stays. */
export function giftCardProblem(error: unknown): GiftCardProblem {
  if (!(error instanceof ApiProblem))
    return {
      text: "We could not reach the restaurant's site. Check your connection and try again.",
    };
  switch (error.code) {
    case "TURNSTILE_REQUIRED":
      return { text: "Please complete the check below, then try again." };
    case "TURNSTILE_FAILED":
      return { text: "The check did not pass. Please do it again." };
    case "GIFT_CARDS_NOT_SOLD":
      return { text: "The restaurant doesn't sell gift cards here right now." };
    case "PAYMENTS_NOT_CONFIGURED":
      return {
        text: "The restaurant can't take card payments right now. Nothing was charged.",
      };
    case "GIFT_CARD_NOT_FOUND":
      return { text: "We don't know this code. Check it and try again." };
  }
  if (error.status === 429)
    return { text: "Too many tries. Please wait a few minutes." };
  const [first] = error.errors;
  if (error.status === 400 && first?.field)
    return { text: fieldWords(first.field), field: first.field };
  return { text: "That didn't work. Please try again in a moment." };
}

/**
 * Whether the payment for a card arrived: yes, no, or nobody can say yet. The
 * backend makes the card on SUCCEEDED alone. It is a no only where the try is
 * over and took nothing; any other status, and one added later, may still end
 * in a charge.
 */
export function giftCardPaid(status: string | undefined): boolean | undefined {
  switch (status?.toUpperCase()) {
    case "SUCCEEDED":
      return true;
    case "REQUIRES_PAYMENT_METHOD":
    case "CANCELED":
      return false;
    default:
      return undefined;
  }
}

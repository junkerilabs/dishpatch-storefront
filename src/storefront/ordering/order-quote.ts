"use client";

import { useEffect, useRef, useState } from "react";
import { quoteOrder } from "@/api/generated/endpoints/order-quote-controller/order-quote-controller";
import type {
  OrderQuoteResponse,
  PlaceOrderRequest,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { useCustomer } from "@/storefront/customer";

/** The quote is rate limited, so it waits for the guest to stop. */
export const quoteSettleMs = 600;

export type OrderQuote =
  | { status: "none" }
  | { status: "asking"; last?: OrderQuoteResponse }
  | { status: "quoted"; quote: OrderQuoteResponse }
  | { status: "refused"; problem: ApiProblem; last?: OrderQuoteResponse }
  | { status: "failed"; last?: OrderQuoteResponse };

const lastOf = (quote: OrderQuote) =>
  quote.status === "quoted"
    ? quote.quote
    : quote.status === "none"
      ? undefined
      : quote.last;

/**
 * Every part of the order's price, from the server, for exactly this order.
 * It takes the body that placing the order takes, saves nothing and spends
 * nothing. An older answer never replaces a newer one. It is asked for as the
 * customer, or as a guest, and again when that changes.
 *
 * With `guest`, a code that is one guest's own is checked against them. The
 * details change no price, so the one shown stays good meanwhile.
 */
export function useOrderQuote(
  locationId: string | undefined,
  order: Omit<PlaceOrderRequest, "guest"> | undefined,
  guest?: PlaceOrderRequest["guest"],
): OrderQuote {
  const [quote, setQuote] = useState<OrderQuote>({ status: "none" });
  const latest = useRef(0);
  const priced = useRef<string>(undefined);
  const price = order ? JSON.stringify([locationId, order]) : undefined;
  const body = order
    ? JSON.stringify(guest ? { ...order, guest } : order)
    : undefined;
  const asGuest = !useCustomer();

  useEffect(() => {
    const turn = ++latest.current;
    if (!locationId || !body) {
      setQuote({ status: "none" });
      return;
    }
    const samePrice = priced.current === price;
    priced.current = price;
    setQuote((before) =>
      samePrice && before.status === "quoted"
        ? before
        : { status: "asking", last: lastOf(before) },
    );
    const wait = setTimeout(async () => {
      try {
        const answer = await quoteOrder(locationId, JSON.parse(body), {
          asGuest,
        });
        if (turn === latest.current)
          setQuote({ status: "quoted", quote: answer.data });
      } catch (error) {
        if (turn !== latest.current) return;
        setQuote((before) =>
          error instanceof ApiProblem && error.status < 500 && error.code
            ? { status: "refused", problem: error, last: lastOf(before) }
            : { status: "failed", last: lastOf(before) },
        );
      }
    }, quoteSettleMs);
    return () => clearTimeout(wait);
  }, [locationId, body, price, asGuest]);

  return quote;
}

export const quoteOf = lastOf;

/**
 * A code that saves no more than what comes off by itself is let go, so the
 * order goes on with the better discount. Answers what the guest reads then,
 * until another code is tried.
 */
export function useBetterDiscount(
  quote: OrderQuote,
  code: string | undefined,
  letGo: () => void,
): string | undefined {
  const [said, setSaid] = useState<string>();
  const savesLess =
    code !== undefined &&
    quote.status === "refused" &&
    quote.problem.code === "COUPON_SAVES_LESS";
  useEffect(() => {
    if (code) setSaid(undefined);
  }, [code]);
  useEffect(() => {
    if (!savesLess) return;
    setSaid(couponMessage("COUPON_SAVES_LESS"));
    letGo();
  }, [savesLess, letGo]);
  return said;
}

/** What a refused promo code means, by the backend's code. */
export function couponMessage(code: string | undefined): string | undefined {
  switch (code) {
    case "COUPON_NOT_FOUND":
      return "That code isn't valid. Check the spelling.";
    case "COUPON_NOT_VALID":
      return "That code isn't active right now.";
    case "COUPON_WRONG_LOCATION":
      return "That code isn't valid at this location.";
    case "COUPON_SIGN_IN_REQUIRED":
      return "Sign in to use that code.";
    case "COUPON_NOT_FOR_CUSTOMER":
      return "That code isn't valid for your account.";
    case "COUPON_ALREADY_USED":
    case "COUPON_CUSTOMER_LIMIT":
      return "That code has already been used.";
    case "COUPON_FIRST_ORDER_ONLY":
      return "That code is for first orders only.";
    case "COUPON_MINIMUM_ORDER":
      return "Your order is below the minimum for that code. Add more items.";
    case "COUPON_NOT_FOR_GUEST":
      return "This code is for a different email address.";
    case "COUPON_SAVES_LESS":
      return "This order already has a better discount.";
    case "COUPON_NO_ELIGIBLE_ITEMS":
    case "COUPON_NO_DISCOUNT":
      return "That code doesn't apply to these items.";
    default:
      return undefined;
  }
}

/** What a refused reward or points choice means, by the backend's code. */
export function loyaltyMessage(code: string | undefined): string | undefined {
  switch (code) {
    case "LOYALTY_REWARD_UNAVAILABLE":
      return "That reward can't be used on this order.";
    case "LOYALTY_INSUFFICIENT_POINTS":
      return "You don't have that many points.";
    case "LOYALTY_POINTS_OVER_LIMIT":
      return "Points can cover only part of this order. Use fewer points.";
    case "LOYALTY_POINTS_BELOW_MINIMUM":
    case "LOYALTY_POINTS_NOT_IN_BLOCKS":
    case "LOYALTY_POINTS_NOT_POSITIVE":
      return "That number of points can't be used. See the amounts below.";
    case "LOYALTY_POINTS_DISABLED":
      return "Points can't be used here. You can still use a reward.";
    case "LOYALTY_PROGRAM_OFF":
      return "Rewards aren't available at this location right now.";
    case "LOYALTY_SIGN_IN_REQUIRED":
      return "Sign in to use your points.";
    case "LOYALTY_MEMBERSHIP_LEFT":
      return "Join the rewards program again to use your points.";
    case "LOYALTY_REWARD_AND_POINTS":
      return "Choose a reward or points, not both.";
    case "LOYALTY_DISCOUNT_CHANGED":
      return "Your points changed. Check the total and place your order again.";
    default:
      return undefined;
  }
}

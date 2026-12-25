"use client";

import { useEffect, useRef, useState } from "react";
import { quoteOrder } from "@/api/generated/endpoints/order-quote-controller/order-quote-controller";
import type {
  OrderQuoteResponse,
  PlaceOrderRequest,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";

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
 * nothing. An older answer never replaces a newer one.
 */
export function useOrderQuote(
  locationId: string | undefined,
  order: Omit<PlaceOrderRequest, "guest"> | undefined,
): OrderQuote {
  const [quote, setQuote] = useState<OrderQuote>({ status: "none" });
  const latest = useRef(0);
  const body = order ? JSON.stringify(order) : undefined;

  useEffect(() => {
    const turn = ++latest.current;
    if (!locationId || !body) {
      setQuote({ status: "none" });
      return;
    }
    setQuote((before) => ({ status: "asking", last: lastOf(before) }));
    const wait = setTimeout(async () => {
      try {
        const answer = await quoteOrder(locationId, JSON.parse(body));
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
  }, [locationId, body]);

  return quote;
}

export const quoteOf = lastOf;

/** What a refused promo code means, by the backend's code. */
export function couponMessage(code: string | undefined): string | undefined {
  switch (code) {
    case "COUPON_NOT_FOUND":
      return "We do not know that code. Check the spelling.";
    case "COUPON_NOT_VALID":
      return "That code is not running right now.";
    case "COUPON_WRONG_LOCATION":
      return "That code is not for this location.";
    case "COUPON_SIGN_IN_REQUIRED":
      return "Sign in to use that code.";
    case "COUPON_NOT_FOR_CUSTOMER":
      return "That code is not for this account.";
    case "COUPON_ALREADY_USED":
    case "COUPON_CUSTOMER_LIMIT":
      return "That code has already been used.";
    case "COUPON_FIRST_ORDER_ONLY":
      return "That code is for a first order only.";
    case "COUPON_MINIMUM_ORDER":
      return "This order is too small for that code. Add a little more.";
    case "COUPON_NO_ELIGIBLE_ITEMS":
    case "COUPON_NO_DISCOUNT":
      return "That code does not apply to anything in this order.";
    default:
      return undefined;
  }
}

"use client";

import { Clock, Tag } from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { Location, PlaceOrderRequest } from "@/api/generated/model";
import { checkBody } from "./cart-check";
import type { CartLine } from "./cart-store";
import { coError, coInput, coLink, coStrip } from "./checkout-frame";
import { fittingPlan, offersOf, useOrderPlan } from "./order-plan";
import {
  couponMessage,
  quoteOf,
  useBetterDiscount,
  useOrderQuote,
} from "./order-quote";
import { requestedLabel, soonLine } from "./order-times";
import { money, OrderTotals, offByChoice } from "./order-totals";
import { paymentChoices } from "./payment-rules";

/** How this order is planned: pickup or delivery, from where, and when. */
export function PlanStrip({ location }: { location: Location }) {
  const stored = useOrderPlan(location.id);
  const plan = fittingPlan(stored.plan, offersOf(location));
  const [now] = useState(() => new Date());
  const delivery = plan.fulfillment === "DELIVERY";
  return (
    <p className={`m-0 flex items-center gap-3.5 ${coStrip}`}>
      <Clock size={18} aria-hidden="true" className="shrink-0 text-brand" />
      <span className="grid">
        <b className="text-[15px]">
          {delivery ? "Delivery" : "Pickup"}
          {location.name ? ` · ${location.name}` : ""}
        </b>
        <span className="text-quiet">
          {plan.requestedTime
            ? requestedLabel(plan.requestedTime, location.timeZone, now)
            : ["As soon as possible", soonLine(location, plan.fulfillment)]
                .filter(Boolean)
                .join(" · ")}
        </span>
      </span>
    </p>
  );
}

/**
 * The cart's full price, from the server, with a promo code. The code is kept
 * with the order's plan, so checkout opens with it applied. A delivery has no
 * full price until its address is checked, which happens at checkout.
 */
export function useCartPrice(
  location: Location | undefined,
  lines: CartLine[],
) {
  const stored = useOrderPlan(location?.id);
  const plan = fittingPlan(stored.plan, offersOf(location));
  const method = paymentChoices(location?.paymentMethods, plan.fulfillment)[0]
    ?.value;
  const priceable =
    location !== undefined &&
    plan.fulfillment === "PICKUP" &&
    method !== undefined &&
    lines.length > 0;
  const { couponCode, requestedTime } = plan;
  const order = useMemo((): Omit<PlaceOrderRequest, "guest"> | undefined => {
    if (!priceable || !method) return undefined;
    return {
      ...checkBody(lines, "PICKUP"),
      paymentMethod: method,
      ...(requestedTime ? { requestedTime } : {}),
      ...(couponCode ? { couponCode } : {}),
    };
  }, [priceable, method, lines, requestedTime, couponCode]);
  const quote = useOrderQuote(location?.id, order);
  const codeProblem =
    couponCode && quote.status === "refused"
      ? couponMessage(quote.problem.code)
      : undefined;
  const setCode = (next: string | undefined) =>
    stored.set({ ...plan, couponCode: next });
  const betterDiscount = useBetterDiscount(quote, couponCode, () =>
    setCode(undefined),
  );
  return {
    priceable,
    quote,
    shown: order ? quoteOf(quote) : undefined,
    code: couponCode,
    codeProblem,
    betterDiscount,
    setCode,
  };
}

export function CartPrice({
  price,
}: {
  price: ReturnType<typeof useCartPrice>;
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const { quote, shown, code, codeProblem, betterDiscount, setCode } = price;
  const applied =
    code && quote.status === "quoted" && !codeProblem ? code : undefined;
  return (
    <>
      {applied ? (
        <div className={`flex items-center gap-3 ${coStrip}`}>
          <Tag size={18} aria-hidden="true" className="shrink-0 text-brand" />
          <p role="status" className="m-0 flex-1">
            <b>{applied}</b>{" "}
            {offByChoice(shown)
              ? "applied"
              : "is valid, but doesn't lower this total"}
          </p>
          <button
            type="button"
            className={coLink}
            onClick={() => {
              setCode(undefined);
              setTyped("");
            }}
          >
            Remove <span className="sr-only">the promo code</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-code`} className="font-bold text-[14px]">
            Promo code
          </label>
          <div className="flex gap-2">
            <input
              id={`${id}-code`}
              aria-invalid={codeProblem ? true : undefined}
              aria-describedby={`${id}-says`}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") setCode(typed.trim() || undefined);
              }}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={50}
              className={`${coInput} min-w-0 flex-1`}
            />
            <button
              type="button"
              className="sf-btn sf-btn-o cursor-pointer bg-transparent"
              onClick={() => setCode(typed.trim() || undefined)}
            >
              Apply
            </button>
          </div>
          <p
            id={`${id}-says`}
            role="status"
            className={`${coError} empty:hidden`}
          >
            {codeProblem ?? betterDiscount}
          </p>
          {codeProblem && code && (
            <RefusedCode
              code={code}
              onRemove={() => {
                setCode(undefined);
                setTyped("");
              }}
            />
          )}
        </div>
      )}
      <OrderTotals
        quote={codeProblem && offByChoice(shown) ? undefined : shown}
        busy={quote.status === "asking"}
      />
    </>
  );
}

/** The way on with a refused code, which may have come from a link. */
export function RefusedCode({
  code,
  onRemove,
}: {
  code: string;
  onRemove: () => void;
}) {
  return (
    <button
      type="button"
      className={`${coLink} justify-self-start`}
      onClick={onRemove}
    >
      Remove <span className="sr-only">{code}</span>
    </button>
  );
}

export const cartTotal = (price: ReturnType<typeof useCartPrice>) =>
  price.quote.status === "quoted" && price.shown
    ? money(price.shown.total, price.shown.currency)
    : "";

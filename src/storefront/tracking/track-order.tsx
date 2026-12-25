"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getGuestOrderByLink } from "@/api/generated/endpoints/guest-order-controller/guest-order-controller";
import { getOrder } from "@/api/generated/endpoints/order-controller/order-controller";
import type { Location, OrderResponse } from "@/api/generated/model";
import type { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { formatMoney } from "@/lib/money";
import { CardPayment } from "@/storefront/ordering/card-payment";
import { pages } from "@/storefront/site/pages";
import {
  askEveryMs,
  orderIdFrom,
  orderLinkFrom,
  paymentLine,
  trackingOf,
} from "./track-rules";

/** A part of the price that is there and is not zero. */
const charged = (amount: string | undefined) =>
  amount !== undefined && !/^-?0*(\.0*)?$/.test(amount);

function useHidden() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const read = () => setHidden(document.hidden);
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, []);
  return hidden;
}

const card = "grid gap-3 rounded-panel border border-line bg-card p-[22px]";

/**
 * Where an order is, for the guest who placed it. A guest opens it with the
 * order's link, a signed-in customer with the order itself. The page asks
 * for changes while it is open and stops at the last step. There is no map,
 * arrival time or card number: the backend has none.
 */
export function TrackOrder({ location }: { location: Location | undefined }) {
  const asked = useSearchParams();
  const token = orderLinkFrom(asked.get("token"));
  const orderId = orderIdFrom(asked.get("order"));
  const session = useSession();
  const hidden = useHidden();
  const [paying, setPaying] = useState(false);
  const ready = token ? true : orderId ? session.status === "signedIn" : false;

  const found = useQuery<OrderResponse, ApiProblem>({
    queryKey: ["track-order", token ?? orderId],
    queryFn: async ({ signal }) =>
      (token
        ? await getGuestOrderByLink(token, { signal })
        : await getOrder(orderId ?? "", { signal })
      ).data,
    enabled: ready,
    retry: (count, problem) => problem.status >= 500 && count < 2,
    refetchInterval: (query) =>
      query.state.status === "error"
        ? false
        : askEveryMs(
            hidden,
            query.state.data ? trackingOf(query.state.data).finished : false,
          ),
    refetchIntervalInBackground: true,
  });

  const timeZone = location?.timeZone;
  const time = (at: string | undefined) => {
    if (!at) return undefined;
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return undefined;
    try {
      return new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone,
      }).format(date);
    } catch {
      return undefined;
    }
  };
  const phone = location?.phone;
  const call = phone ? (
    <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className="font-bold">
      {phone}
    </a>
  ) : (
    "the restaurant"
  );

  if (!token && !orderId)
    return (
      <Missing>
        Open this page with the link in your order confirmation email.
      </Missing>
    );
  if (!token && session.status === "signedOut")
    return <Missing>Sign in to see this order.</Missing>;
  if (found.isError && !found.data)
    return (
      <Missing>
        {found.error.status === 404
          ? "We could not find this order. The link may be old or mistyped."
          : found.error.status === 429
            ? "Too many tries. Please wait a moment, then reload this page."
            : "We could not load your order just now. Please reload this page in a moment."}
      </Missing>
    );
  const order = found.data;
  if (!order) return <p className="m-0 text-quiet">Finding your order…</p>;

  const tracking = trackingOf(order);
  const totals = order.totals;
  const money = (amount: string | undefined) =>
    formatMoney({ amount, currency: totals?.currency });
  const rows: [string, string | undefined, boolean][] = [
    ["Subtotal", totals?.subtotal, true],
    ["Discount", totals?.discount, charged(totals?.discount)],
    ["Delivery fee", totals?.deliveryFee, charged(totals?.deliveryFee)],
    ["Restaurant fee", totals?.restaurantFee, charged(totals?.restaurantFee)],
    ["Service fee", totals?.serviceFee, charged(totals?.serviceFee)],
    ["Tax", totals?.tax, true],
    ["Tip", totals?.tip, charged(totals?.tip)],
    [
      "Credit card surcharge",
      totals?.creditCardSurcharge,
      charged(totals?.creditCardSurcharge),
    ],
  ];
  const isDelivery = order.fulfillment === "DELIVERY";
  const address = isDelivery ? order.deliveryAddress : location?.address;
  const placed = time(order.placedAt);
  const toPay =
    order.payment === "AWAITING_CARD_PAYMENT" && !tracking.cancelled;

  return (
    <div className="flex flex-wrap items-start gap-[clamp(24px,3cqi,40px)]">
      <div className="grid min-w-0 flex-[1_1_340px] gap-6">
        <div className="grid gap-2">
          <p className="m-0 text-quiet">
            Order #{order.orderNumber}
            {placed ? ` · placed at ${placed}` : ""}
          </p>
          {/* Read out when the order moves on. */}
          <div aria-live="polite" aria-atomic="true">
            <h1 className="sf-h m-0 text-(length:--sf-h2)">
              {tracking.headline}
            </h1>
          </div>
          {tracking.detail && <p className="m-0">{tracking.detail}</p>}
          {!tracking.cancelled && address?.line1 && (
            <p className="m-0 text-quiet">
              {isDelivery
                ? "Going to "
                : `Collect it from ${location?.name ?? "the restaurant"}, `}
              {address.line1}
              {address.city ? `, ${address.city}` : ""}.
            </p>
          )}
          {found.isError && (
            <p role="alert" className="m-0 font-semibold">
              Connection lost. This is the last we heard. Reload the page to try
              again.
            </p>
          )}
        </div>

        {toPay && (
          <section aria-label="Payment" className={card}>
            <h2 className="sf-h m-0 text-[24px]">Pay for your order</h2>
            {paying ? (
              <CardPayment
                orderId={order.id}
                guestToken={token}
                onPaid={() => void found.refetch()}
              />
            ) : (
              <>
                {/* A payment made a moment ago can take a few seconds to
                    show, so the card form opens only when asked for. */}
                <p className="m-0">
                  This order is not paid yet. If you have just paid, wait a
                  moment: this page updates by itself.
                </p>
                <button
                  type="button"
                  onClick={() => setPaying(true)}
                  className="sf-btn sf-btn-o cursor-pointer justify-self-start bg-transparent"
                >
                  Pay by card
                </button>
              </>
            )}
          </section>
        )}

        {tracking.steps.length > 0 && (
          <section aria-labelledby="track-steps" className={card}>
            <h2 id="track-steps" className="sf-h m-0 text-[24px]">
              Order progress
            </h2>
            <ol className="m-0 grid list-none gap-0 p-0">
              {tracking.steps.map((step, index) => (
                <li
                  key={step.key}
                  aria-current={step.state === "now" ? "step" : undefined}
                  className="grid grid-cols-[28px_1fr_auto] items-start gap-x-3"
                >
                  <span className="grid justify-items-center" aria-hidden>
                    <span
                      className={`grid size-[22px] place-items-center rounded-full border-2 text-[13px] font-bold ${
                        step.state === "later"
                          ? "border-line text-transparent"
                          : "border-brand bg-brand text-on-brand"
                      }`}
                    >
                      {step.state === "done" ? "✓" : "•"}
                    </span>
                    {index < tracking.steps.length - 1 && (
                      <span
                        className={`h-7 w-0.5 ${step.state === "done" ? "bg-brand" : "bg-line"}`}
                      />
                    )}
                  </span>
                  <span
                    className={
                      step.state === "later"
                        ? "text-quiet"
                        : step.state === "now"
                          ? "font-bold"
                          : ""
                    }
                  >
                    {step.label}
                    <span className="sr-only">
                      {step.state === "done"
                        ? ", done"
                        : step.state === "now"
                          ? ", now"
                          : ", not yet"}
                    </span>
                  </span>
                  <span className="text-[14px] text-quiet">
                    {step.state !== "later" && time(step.at)}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section aria-labelledby="track-help" className={card}>
          <h2 id="track-help" className="sf-h m-0 text-[24px]">
            Something not right?
          </h2>
          <p className="m-0">
            Call {call} and mention order #{order.orderNumber}.
            {!tracking.finished &&
              " To change or cancel your order, call straight away."}
          </p>
        </section>
      </div>

      <aside
        aria-label="Your order"
        className={`${card} flex-[1_1_300px] gap-4`}
      >
        <h2 className="sf-h m-0 text-[24px]">Order #{order.orderNumber}</h2>
        <ul className="m-0 grid list-none gap-2.5 border-line border-y p-0 py-3">
          {(order.lines ?? []).map((line) => (
            <li key={line.lineId} className="grid grid-cols-[1fr_auto] gap-x-3">
              <span>
                <b>{line.quantity} ×</b> {line.itemName}
              </span>
              <span>{money(line.lineTotal)}</span>
              {(line.modifiers?.length ?? 0) > 0 && (
                <span className="col-span-2 text-[14px] text-quiet">
                  {line.modifiers
                    ?.map((choice) => choice.choiceName)
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
            </li>
          ))}
        </ul>
        <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
          {rows.map(
            ([name, amount, show]) =>
              show &&
              amount !== undefined && (
                <div key={name} className="contents">
                  <dt className="text-quiet">{name}</dt>
                  <dd className="m-0">
                    {name === "Discount" && !amount.startsWith("-") ? "−" : ""}
                    {money(amount)}
                  </dd>
                </div>
              ),
          )}
          <dt className="font-bold text-[19px]">Total</dt>
          <dd className="m-0 font-bold text-[19px]">{money(totals?.total)}</dd>
          {charged(totals?.refunded) && (
            <div className="contents">
              <dt className="text-quiet">Refunded</dt>
              <dd className="m-0">{money(totals?.refunded)}</dd>
            </div>
          )}
        </dl>
        {paymentLine(order.payment) && (
          <p className="m-0 text-quiet">
            {paymentLine(order.payment)}
            {order.payment === "CASH_DUE" &&
              (isDelivery ? " on delivery" : " when you collect it")}
          </p>
        )}
        <button
          type="button"
          className="sf-btn sf-btn-o cursor-pointer justify-center print:hidden"
          onClick={() => window.print()}
        >
          Print receipt
        </button>
        <Link
          className="sf-btn sf-btn-o justify-center print:hidden"
          href={pages.menu}
        >
          Back to the menu
        </Link>
      </aside>
    </div>
  );
}

function Missing({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid justify-items-start gap-3">
      <h1 className="sf-h m-0 text-(length:--sf-h2)">Your order</h1>
      <p role="alert" className="m-0">
        {children}
      </p>
      <Link className="sf-btn sf-btn-o" href={pages.menu}>
        See the menu
      </Link>
    </div>
  );
}

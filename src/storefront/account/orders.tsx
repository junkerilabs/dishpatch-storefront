"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { listOrders } from "@/api/generated/endpoints/order-controller/order-controller";
import type {
  OrderResponse,
  OrderSummaryResponse,
} from "@/api/generated/model";
import { formatMoney } from "@/lib/money";
import { useCart } from "@/storefront/ordering/cart-store";
import type { Dish } from "@/storefront/site/dishes";
import { pages } from "@/storefront/site/pages";
import { StepDot } from "@/storefront/tracking/step-dot";
import { trackHref, trackingOf } from "@/storefront/tracking/track-rules";
import {
  accountCard,
  accountLink,
  accountPrimary,
  Said,
} from "./account-frame";
import { accountProblem } from "./account-problems";
import {
  dayInWords,
  inProgress,
  type LeftOut,
  leftOutWords,
  linesInWords,
  orderAgain,
} from "./orders-rules";

export type OrdersProps = {
  dishes: Dish[];
  /** Names of the restaurant's locations, by id. */
  locations: Record<string, string>;
  /** The location whose menu and cart this site shows. */
  locationId?: string;
  timeZone?: string;
};

const pageSize = 10;
const total = (order: OrderSummaryResponse) =>
  formatMoney({ amount: order.total, currency: order.currency });
const fulfillmentWords = (order: OrderSummaryResponse) =>
  order.fulfillment === "DELIVERY" ? "Delivery" : "Pickup";

/** "6:22 PM" in the restaurant's own time, or nothing. */
function timeOf(at: string | undefined, timeZone: string | undefined) {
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
}

type Again = { orderId: string; added: number; leftOut: LeftOut[] };

function AgainNote({ again }: { again: Again }) {
  return (
    <div role="status" className="grid gap-1.5 rounded-button bg-band p-3.5">
      <p className="m-0 font-bold">
        {again.added === 0
          ? "Nothing from this order can be ordered right now."
          : again.leftOut.length === 0
            ? "Added to your order."
            : "Added to your order, except:"}
      </p>
      {again.leftOut.length > 0 && (
        <ul className="m-0 grid gap-0.5 pl-5 text-[15px]">
          {again.leftOut.map((left) => (
            <li key={`${left.name}-${left.why}`}>
              {left.name}: {leftOutWords[left.why]}
            </li>
          ))}
        </ul>
      )}
      {again.added > 0 && (
        <Link href={pages.cart ?? "/cart"} className="font-bold">
          See your order
        </Link>
      )}
    </div>
  );
}

/** Up to two of the order's dishes, as they look on today's menu. */
function Photos({
  order,
  menu,
}: {
  order: OrderSummaryResponse;
  menu: ReadonlyMap<string, Dish>;
}) {
  const photos = (order.lines ?? [])
    .flatMap((line) => menu.get(line.itemId ?? "")?.imageUrl ?? [])
    .slice(0, 2);
  if (photos.length === 0) return null;
  return (
    <span aria-hidden className="flex shrink-0">
      {photos.map((url, index) => (
        // biome-ignore lint/performance/noImgElement: a small decorative photo from the restaurant's own storage
        <img
          key={url}
          src={url}
          alt=""
          loading="lazy"
          className={`size-14 rounded-full border-[3px] border-card bg-slot object-cover ${index > 0 ? "-ml-4" : ""}`}
        />
      ))}
    </span>
  );
}

/** The customer's orders: those in progress, then past ones to order again. */
export function Orders({
  dishes,
  locations,
  locationId,
  timeZone,
}: OrdersProps) {
  const [orders, setOrders] = useState<OrderSummaryResponse[]>();
  const [cursor, setCursor] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [again, setAgain] = useState<Again>();
  const cart = useCart(locationId);
  const menu = useMemo(
    () => new Map(dishes.map((dish) => [dish.id, dish])),
    [dishes],
  );

  const read = useCallback(async (from?: string) => {
    setBusy(true);
    setProblem(undefined);
    try {
      const { data } = await listOrders({ size: pageSize, cursor: from });
      setOrders((before) => [
        ...(from ? (before ?? []) : []),
        ...(data.orders ?? []),
      ]);
      setCursor(data.nextCursor);
    } catch (error) {
      setProblem(accountProblem(error));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void read();
  }, [read]);

  const open = (orders ?? []).filter(inProgress);
  const past = (orders ?? []).filter((order) => !inProgress(order));
  const where = (order: OrderSummaryResponse) =>
    order.locationId ? locations[order.locationId] : undefined;

  function addAgain(order: OrderSummaryResponse) {
    const { add, leftOut } = orderAgain(order.lines, menu);
    for (const line of add) cart.add(line);
    setAgain({ orderId: order.id ?? "", added: add.length, leftOut });
  }

  return (
    <>
      {orders === undefined && !problem && (
        <p className="m-0 text-quiet" aria-busy>
          Reading your orders…
        </p>
      )}
      {orders?.length === 0 && (
        <div className={accountCard}>
          <p className="m-0">You have not ordered here yet.</p>
          <Link
            href={pages.menu}
            className={`${accountPrimary} justify-self-start no-underline`}
          >
            See the menu
          </Link>
        </div>
      )}
      {open.map((order) => {
        const tracking = trackingOf(order as OrderResponse);
        return (
          <section
            key={order.id}
            data-order
            aria-label={`Order ${order.orderNumber} in progress`}
            className="rounded-panel border-2 border-brand bg-card p-[clamp(18px,2.4cqi,28px)]"
          >
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3.5">
              <div className="min-w-0">
                <p className="sf-eb text-brand">
                  In progress · order #{order.orderNumber}
                </p>
                <h2 className="sf-h mt-2 mb-0 text-[clamp(26px,3.2cqi,40px)]">
                  {tracking.headline}
                </h2>
                <p className="mt-1.5 mb-0 text-quiet">
                  {[fulfillmentWords(order), where(order)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {order.id && (
                <Link
                  href={trackHref({ id: order.id })}
                  className="sf-btn sf-btn-o min-h-[46px] px-[18px] text-[15px] no-underline"
                >
                  Track this order
                </Link>
              )}
            </div>
            {tracking.steps.length > 0 && (
              <ol
                className="mt-6 mb-0 grid list-none gap-2 p-0"
                style={{
                  gridTemplateColumns: `repeat(${tracking.steps.length},minmax(0,1fr))`,
                }}
              >
                {tracking.steps.map((step, index) => (
                  <li
                    key={step.key}
                    aria-current={step.state === "now" ? "step" : undefined}
                    className="relative flex flex-col gap-2"
                  >
                    {index > 0 && (
                      <span
                        aria-hidden
                        className={`absolute top-3.5 right-[calc(100%-4px)] h-[3px] w-[calc(100%-38px)] rounded-sm ${step.state === "later" ? "bg-line" : "bg-brand"}`}
                      />
                    )}
                    <span aria-hidden>
                      <StepDot step={step} />
                    </span>
                    <span
                      className={`text-[clamp(13px,1.3cqi,16px)] [overflow-wrap:anywhere] ${step.state === "later" ? "font-medium text-quiet" : "font-bold"}`}
                    >
                      {step.label}
                      <span className="sr-only">
                        {step.state === "done"
                          ? " (done)"
                          : step.state === "now"
                            ? " (now)"
                            : ""}
                      </span>
                    </span>
                    {step.state !== "later" && timeOf(step.at, timeZone) && (
                      <span className="text-[13px] text-quiet">
                        {timeOf(step.at, timeZone)}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            )}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-line border-t pt-4">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {linesInWords(order.lines)}
              </span>
              <span className="font-bold">{total(order)}</span>
            </div>
          </section>
        );
      })}
      {past.length > 0 && (
        <section aria-labelledby="past-orders" className="grid gap-4">
          <h2
            id="past-orders"
            className="sf-h m-0 mt-6 text-[clamp(22px,2.6cqi,32px)]"
          >
            Past orders
          </h2>
          <ul className="m-0 grid list-none gap-3 p-0">
            {past.map((order) => (
              <li
                key={order.id}
                data-order
                className="grid gap-3 rounded-panel border border-line bg-card px-5 py-4"
              >
                <div className="flex flex-wrap items-center gap-x-5 gap-y-3.5">
                  <Photos order={order} menu={menu} />
                  <div className="grid min-w-0 flex-[1_1_240px] [overflow-wrap:anywhere]">
                    <span className="font-bold">
                      {dayInWords(order.placedAt, timeZone)}
                      {order.status === "CANCELLED" && " · Cancelled"}
                    </span>
                    <span className="text-[15px] text-quiet">
                      {linesInWords(order.lines)}
                    </span>
                    <span className="text-[14px] text-quiet">
                      {[
                        fulfillmentWords(order),
                        where(order),
                        `#${order.orderNumber}`,
                        total(order),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                  <div className="flex items-center gap-4">
                    {order.id && (
                      <Link
                        href={trackHref({ id: order.id })}
                        className="flex min-h-[44px] items-center font-semibold text-[15px] underline"
                      >
                        Receipt
                        <span className="sr-only">
                          {" "}
                          for order {order.orderNumber}
                        </span>
                      </Link>
                    )}
                    {/* Another location's dishes are not on this menu. */}
                    {(!order.locationId || order.locationId === locationId) && (
                      <button
                        type="button"
                        className={`${accountPrimary} min-h-[46px] px-5 text-[15px]`}
                        onClick={() => addAgain(order)}
                      >
                        Order again
                        <span className="sr-only">
                          {" "}
                          order {order.orderNumber}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
                {again && again.orderId === order.id && (
                  <AgainNote again={again} />
                )}
              </li>
            ))}
          </ul>
          {cursor && (
            <button
              type="button"
              disabled={busy}
              className={`${accountLink} justify-self-center`}
              onClick={() => void read(cursor)}
            >
              {busy ? "Reading…" : "Show older orders"}
            </button>
          )}
        </section>
      )}
      <Said text={problem} />
      {problem && (
        <button
          type="button"
          className={`${accountLink} justify-self-start`}
          onClick={() => void read(orders ? cursor : undefined)}
        >
          Try again
        </button>
      )}
    </>
  );
}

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
          className={`size-14 rounded-full border-2 border-card object-cover ${index > 0 ? "-ml-4" : ""}`}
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
            className={accountCard.replace(
              "border border-line",
              "border-2 border-brand",
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="grid min-w-0 gap-1.5">
                <p className="m-0 font-bold text-[13px] text-brand uppercase tracking-wider">
                  In progress · order #{order.orderNumber}
                </p>
                <h2 className="sf-h m-0 text-[clamp(24px,4cqi,34px)]">
                  {tracking.headline}
                </h2>
                <p className="m-0 text-quiet">
                  {[fulfillmentWords(order), where(order)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {order.id && (
                <Link
                  href={trackHref({ id: order.id })}
                  className="sf-btn sf-btn-o no-underline"
                >
                  Track this order
                </Link>
              )}
            </div>
            {tracking.steps.length > 0 && (
              <ol className="m-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0">
                {tracking.steps.map((step) => (
                  <li
                    key={step.key}
                    aria-current={step.state === "now" ? "step" : undefined}
                    className={`flex items-center gap-2 text-[15px] ${
                      step.state === "later" ? "text-quiet" : "font-bold"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`size-3.5 rounded-full border-2 ${
                        step.state === "done"
                          ? "border-brand bg-brand"
                          : step.state === "now"
                            ? "border-brand"
                            : "border-line"
                      }`}
                    />
                    {step.label}
                    <span className="sr-only">
                      {step.state === "done"
                        ? " (done)"
                        : step.state === "now"
                          ? " (now)"
                          : ""}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <div className="flex flex-wrap items-baseline justify-between gap-3 border-line border-t pt-4">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {linesInWords(order.lines)}
              </span>
              <span className="font-bold">{total(order)}</span>
            </div>
          </section>
        );
      })}
      {past.length > 0 && (
        <section aria-labelledby="past-orders" className="grid gap-3.5">
          <h2 id="past-orders" className="sf-h m-0 mt-2 text-[26px]">
            Past orders
          </h2>
          <ul className="m-0 grid list-none gap-3.5 p-0">
            {past.map((order) => (
              <li
                key={order.id}
                data-order
                className="grid gap-3 rounded-panel border border-line bg-card p-[clamp(14px,2.4cqi,22px)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                  <Photos order={order} menu={menu} />
                  <div className="grid min-w-0 flex-[1_1_260px] gap-0.5 [overflow-wrap:anywhere]">
                    <span className="font-bold">
                      {dayInWords(order.placedAt, timeZone)}
                      {order.status === "CANCELLED" && " · Cancelled"}
                    </span>
                    <span>{linesInWords(order.lines)}</span>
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
                  <div className="flex items-center gap-5">
                    {order.id && (
                      <Link
                        href={trackHref({ id: order.id })}
                        className="flex min-h-[44px] items-center font-bold text-[15px] underline"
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
                        className={accountPrimary}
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

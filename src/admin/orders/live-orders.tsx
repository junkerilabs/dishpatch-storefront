"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ShoppingBagIcon, TruckIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import {
  changeOrderStatus,
  getListOrdersQueryKey,
  getOrder,
  useListOrders,
} from "@/api/generated/endpoints/order-controller/order-controller";
import type { OrderSummaryResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { Button } from "@/components/admin/button";
import { Card, Mono } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { adminHref, useScreenLocation } from "../locations";
import { useListParams } from "../use-list-params";
import {
  ago,
  fulfillmentWords,
  heldRows,
  isUnpaid,
  nextStep,
  openStatuses,
  paymentWords,
  type Stage,
  type Step,
  sortOpen,
  stageNames,
  stageOf,
  stages,
  stageTones,
} from "./order-rules";
import { OrdersBar } from "./orders-bar";

/** How often the list asks the backend again. Live updates come later. */
export const refreshEveryMs = 5000;
/** How long after the last touch the rows stay where they are. */
export const holdForMs = 3000;

type Filter = "all" | Stage;
const filters: readonly Filter[] = ["all", ...stages];
const filterNames: Record<Filter, string> = { all: "All open", ...stageNames };

/** The time, ticking, so "9 min ago" stays true without a reload. */
function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/**
 * True from a touch, a press or a key on the list until a short while after
 * the last one. While it is true the rows do not change places.
 */
function useHold() {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touch = () => {
    setHolding(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHolding(false), holdForMs);
  };
  useEffect(() => {
    // The list is kept, hidden, while an order's page is open, and its
    // timer is cleared then. Coming back starts with nothing held, or the
    // rows would stay frozen as they were when the order was opened.
    setHolding(false);
    return () => clearTimeout(timer.current);
  }, []);
  return { holding, touch };
}

function Items({ order }: { order: OrderSummaryResponse }) {
  return (
    <>
      <ul className="m-0 list-none p-0">
        {(order.lines ?? []).map((line, index) => {
          const details = [
            ...(line.modifiers ?? []).map((choice) => choice.choiceName),
            line.specialInstructions,
          ].filter(Boolean);
          return (
            <li key={line.lineId ?? index}>
              <b>{line.quantity} ×</b> {line.itemName}
              {details.length > 0 ? (
                <span className="text-mut text-[13px]">
                  {" "}
                  · {details.join(" · ")}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {order.specialInstructions ? (
        <p className="text-warntx mt-1 text-[13px] font-bold">
          Note: {order.specialInstructions}
        </p>
      ) : null}
    </>
  );
}

function Kind({ order }: { order: OrderSummaryResponse }) {
  const Icon = order.fulfillment === "DELIVERY" ? TruckIcon : ShoppingBagIcon;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <Icon aria-hidden="true" className="size-3.5" />
      {fulfillmentWords(order)}
    </span>
  );
}

function StageChip({ order }: { order: OrderSummaryResponse }) {
  const stage = stageOf(order);
  // An order that left the open list while a finger held the rows still.
  if (!stage) return <Chip>No longer open</Chip>;
  return <Chip tone={stageTones[stage]}>{stageNames[stage]}</Chip>;
}

/** The row's one button, or why it has none. */
function Next({
  order,
  busy,
  grow,
  onStep,
}: {
  order: OrderSummaryResponse;
  busy: boolean;
  grow?: boolean;
  onStep: (order: OrderSummaryResponse, step: Step) => void;
}) {
  const step = nextStep(order);
  if (step)
    return (
      <Button
        variant={stageOf(order) === "new" ? "primary" : "dark"}
        small
        busy={busy}
        className={grow ? "flex-1" : undefined}
        onClick={() => onStep(order, step)}
      >
        {step.label}
        <span className="sr-only"> for order {order.orderNumber}</span>
      </Button>
    );
  if (isUnpaid(order))
    return (
      <p className="text-mut max-w-[22ch] text-[13px]">
        Waiting for the card payment. It can only wait or be cancelled.
      </p>
    );
  return null;
}

/** Every open order in one list, each moved along with one button. */
export function LiveOrders() {
  const { params, go } = useListParams({ filters: ["show"] });
  // The links keep the address's location; the list asks for the one the
  // shell shows, which for someone with a single location is not in the
  // address at all.
  const keptLocation = params.filters.location;
  const { locationId, ready } = useScreenLocation();
  const show: Filter = filters.includes(params.filters.show as Filter)
    ? (params.filters.show as Filter)
    : "all";

  const query = { statuses: [...openStatuses], locationId, size: 100 };
  const orders = useListOrders(query, {
    query: {
      enabled: ready,
      refetchInterval: refreshEveryMs,
      // Yesterday's answer is better than an empty list while it reloads.
      placeholderData: (previous) => previous,
    },
  });
  const queries = useQueryClient();
  const refresh = () =>
    queries.invalidateQueries({ queryKey: getListOrdersQueryKey(query) });

  const now = useNow();
  const { holding, touch } = useHold();
  const latest = sortOpen(orders.data?.data.orders ?? []);
  const [shown, setShown] = useState(latest);
  const held = holding ? heldRows(shown, latest) : undefined;
  const all = held ? held.rows : latest;
  // Remember what is on screen, to hold it still at the next touch.
  const key = all.map((order) => `${order.id}:${order.status}`).join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the rows
  useEffect(() => {
    if (!holding) setShown(latest);
  }, [key, holding]);

  const counts = Object.fromEntries(
    filters.map((filter) => [
      filter,
      filter === "all"
        ? latest.length
        : latest.filter((order) => stageOf(order) === filter).length,
    ]),
  ) as Record<Filter, number>;
  const rows =
    show === "all"
      ? all
      : all.filter((order) => (stageOf(order) ?? show) === show);

  const [busyId, setBusyId] = useState<string>();
  const [moved, setMoved] = useState<string>();
  const [failure, setFailure] = useState<unknown>();

  async function step(order: OrderSummaryResponse, next: Step) {
    if (!order.id || busyId) return;
    setBusyId(order.id);
    setMoved(undefined);
    setFailure(undefined);
    const already = (current: OrderSummaryResponse["status"]) => {
      const stage = stageOf({ status: current });
      setMoved(
        `Order ${order.orderNumber} was already moved on by someone else${stage ? `: it is now ${stageNames[stage].toLowerCase()}` : ""}.`,
      );
    };
    try {
      // The version the change must carry. It also shows whether someone
      // else moved the order since this list was drawn.
      const fresh = await getOrder(order.id);
      if (fresh.data.status !== order.status) already(fresh.data.status);
      else
        await changeOrderStatus(
          order.id,
          { status: next.to },
          ifMatch(etagOf(fresh)),
        );
    } catch (error) {
      // Someone pressed at the same moment: show what the order is now.
      const beaten =
        error instanceof ApiProblem &&
        (error.status === 412 ||
          error.status === 409 ||
          error.code === "ORDER_STATUS_NOT_ALLOWED");
      if (beaten) {
        const fresh = await getOrder(order.id).catch(() => undefined);
        already(fresh?.data.status);
      } else setFailure(error);
    } finally {
      await refresh();
      setBusyId(undefined);
    }
  }

  const lost = orders.isError || orders.fetchStatus === "paused";
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const count = latest.length;
  const loading = orders.isPending && orders.fetchStatus !== "paused";

  return (
    <PageMain>
      <PageHeader
        title="Orders"
        sub={
          loading
            ? "Loading…"
            : `${count} open ${count === 1 ? "order" : "orders"}`
        }
      />
      {lost ? (
        <Notice tone="warn" title="Connection lost">
          <p>
            This list may be out of date
            {orders.dataUpdatedAt
              ? `: it was last updated at ${formatDate(
                  new Date(orders.dataUpdatedAt).toISOString(),
                  zone,
                  { hour: "numeric", minute: "2-digit", second: "2-digit" },
                )}`
              : ""}
            . It will catch up by itself when the connection is back.
          </p>
        </Notice>
      ) : null}
      {failure ? (
        <ProblemNotice
          title="The order was not changed"
          error={failure}
          onRetry={() => setFailure(undefined)}
        />
      ) : null}
      {moved ? (
        <Notice tone="info">
          <p>{moved}</p>
        </Notice>
      ) : null}

      <OrdersBar
        key={locationId ?? "all"}
        orders={latest}
        loaded={orders.isSuccess && !orders.isPlaceholderData}
      />
      <Card
        aria-label="Open orders"
        onPointerDown={touch}
        onPointerMove={touch}
        onKeyDown={touch}
        onFocus={touch}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <fieldset className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0">
            <legend className="sr-only">Which orders to list</legend>
            {filters.map((filter) => (
              <label key={filter} className="relative block cursor-pointer">
                <input
                  type="radio"
                  name="show"
                  value={filter}
                  checked={filter === show}
                  onChange={() =>
                    go({ filters: { show: filter === "all" ? "" : filter } })
                  }
                  className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0"
                />
                <span className="bg-card border-line peer-checked:bg-ink peer-checked:border-ink peer-checked:text-paper flex min-h-11 items-center justify-center gap-1.5 rounded-md border px-3 text-[15px] font-bold whitespace-nowrap peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accd">
                  {filterNames[filter]}{" "}
                  <span className="font-medium opacity-75">
                    {counts[filter]}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <span className="text-mut hidden text-sm md:inline">
            New first, then the longest wait
          </span>
        </div>

        {held && held.waiting > 0 ? (
          <p role="status" className="bg-soft px-4 py-2 text-sm font-semibold">
            {held.waiting} new {held.waiting === 1 ? "order" : "orders"} will
            show in a moment.
          </p>
        ) : null}

        {loading ? (
          <p role="status" className="text-mut px-4 py-8 text-center">
            Loading open orders…
          </p>
        ) : orders.isError && !orders.data ? (
          <div className="px-4 pb-4">
            <ProblemNotice
              title="The orders could not be loaded"
              error={orders.error}
              onRetry={() => void orders.refetch()}
            />
          </div>
        ) : rows.length === 0 ? (
          <p role="status" className="text-mut px-4 py-8 text-center">
            {show === "all"
              ? "No open orders. New ones show here by themselves."
              : `No orders are ${filterNames[show].toLowerCase()}.`}
          </p>
        ) : (
          <>
            <table className="dp-table max-md:hidden" aria-label="Open orders">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Guest</th>
                  <th scope="col">Items</th>
                  <th scope="col" className="num">
                    Total
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Next step</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((order) => (
                  <tr
                    key={order.id}
                    data-order={order.id}
                    className="[&>td]:align-top"
                  >
                    <td>
                      <Link
                        href={adminHref(`/orders/${order.id}`, keptLocation)}
                        className="text-base underline underline-offset-[3px]"
                      >
                        <Mono className="text-base font-bold">
                          #{order.orderNumber}
                        </Mono>
                      </Link>
                      <span className="text-mut block text-[13px]">
                        <Kind order={order} />
                      </span>
                      <span className="text-mut block text-[13px] whitespace-nowrap">
                        {ago(order.placedAt, now)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap">
                      <b className="text-[15px]">{order.guestName}</b>
                    </td>
                    <td>
                      <Items order={order} />
                    </td>
                    <td className="num">
                      <b className="text-[15px]">
                        {formatMoney({
                          amount: order.total,
                          currency: order.currency,
                        })}
                      </b>
                      <span className="text-mut block text-[13px]">
                        {paymentWords(order)}
                      </span>
                    </td>
                    <td>
                      <StageChip order={order} />
                    </td>
                    <td className="w-px">
                      <div className="flex justify-end gap-1.5">
                        <Next
                          order={order}
                          busy={busyId === order.id}
                          onStep={step}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ul
              aria-label="Open orders"
              className="m-0 list-none p-0 text-sm md:hidden"
            >
              {rows.map((order) => (
                <li
                  key={order.id}
                  data-order={order.id}
                  className="border-line grid gap-2 border-t px-4 py-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={adminHref(`/orders/${order.id}`, keptLocation)}
                      className="inline-flex min-h-11 items-center underline underline-offset-[3px]"
                    >
                      <Mono className="text-[17px] font-bold">
                        #{order.orderNumber}
                      </Mono>
                    </Link>
                    <StageChip order={order} />
                  </div>
                  <p>
                    <b className="text-[15px]">{order.guestName}</b>
                    <span className="text-mut flex flex-wrap gap-x-2.5 gap-y-0.5 text-[13px]">
                      <Kind order={order} />
                      <span className="whitespace-nowrap">
                        {ago(order.placedAt, now)}
                      </span>
                    </span>
                  </p>
                  <div>
                    <Items order={order} />
                  </div>
                  <p className="flex justify-between gap-2">
                    <b>
                      {formatMoney({
                        amount: order.total,
                        currency: order.currency,
                      })}
                    </b>
                    <span className="text-mut">{paymentWords(order)}</span>
                  </p>
                  <div className="flex gap-1.5">
                    <Next
                      order={order}
                      busy={busyId === order.id}
                      grow
                      onStep={step}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </PageMain>
  );
}

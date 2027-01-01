"use client";

import {
  MonitorIcon,
  ShoppingBagIcon,
  SmartphoneIcon,
  StoreIcon,
  TruckIcon,
} from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import type { OrderSummaryResponse } from "@/api/generated/model";
import { Button, buttonClass } from "@/components/admin/button";
import { Card, Mono } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { askedFor } from "@/lib/asked-for";
import { formatMoney } from "@/lib/money";
import { adminHref } from "../locations";
import { useListParams } from "../use-list-params";
import { LiveState } from "./live-state";
import {
  ago,
  fulfillmentWords,
  isUnpaid,
  nextStep,
  nowThenLater,
  orderName,
  paymentWords,
  type Step,
  sourceWords,
  stageNames,
  stageOf,
  stageTones,
} from "./order-rules";
import { OrdersBar } from "./orders-bar";
import {
  type Filter,
  filterNames,
  filters,
  useNow,
  useOpenOrders,
} from "./use-open-orders";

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

/** "From the app": only on an order that did not come from the website. */
function Source({ order }: { order: OrderSummaryResponse }) {
  const words = sourceWords(order);
  if (!words) return null;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {order.channel === "APP" ? (
        <SmartphoneIcon aria-hidden="true" className="size-3.5" />
      ) : (
        <StoreIcon aria-hidden="true" className="size-3.5" />
      )}
      {words}
    </span>
  );
}

/** "For tomorrow at 6:30 PM": only on an order asked for a set time. */
function AskedFor({ words }: { words: string | undefined }) {
  if (!words) return null;
  return (
    <span className="text-ink block text-[13px] font-bold">For {words}</span>
  );
}

const laterHeading = "For later · not to start yet";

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
  const show: Filter = filters.includes(params.filters.show as Filter)
    ? (params.filters.show as Filter)
    : "all";

  const list = useOpenOrders(show);
  const { latest, rows, counts, busyId, moved, failure, step, touch } = list;
  const now = useNow();
  const count = latest.length;
  const { loading } = list;
  // Orders asked for a later time stand apart, under their own heading.
  const grouped = nowThenLater(rows, now);
  const askedWords = (order: OrderSummaryResponse) =>
    askedFor(order.requestedTime, list.zoneOf(order), now);

  return (
    <PageMain>
      <PageHeader
        title="Orders"
        sub={
          loading ? (
            "Loading…"
          ) : (
            <>
              {count} open {count === 1 ? "order" : "orders"}
              <LiveState live={list.live} lost={list.lost} />
            </>
          )
        }
      >
        <Link
          href={adminHref("/orders/kitchen", keptLocation)}
          className={buttonClass("outline", false, "max-md:hidden")}
        >
          <MonitorIcon aria-hidden="true" className="size-[18px]" />
          Kitchen view
        </Link>
      </PageHeader>
      {list.lost ? (
        <Notice tone="warn" title="Connection lost">
          <p>
            This list may be out of date
            {list.updatedAt ? `: it was last updated at ${list.updatedAt}` : ""}
            . It will catch up by itself when the connection is back.
          </p>
        </Notice>
      ) : null}
      {failure ? (
        <ProblemNotice
          title="The order was not changed"
          error={failure}
          onRetry={list.clearFailure}
        />
      ) : null}
      {moved ? (
        <Notice tone="info">
          <p>{moved}</p>
        </Notice>
      ) : null}

      <OrdersBar
        key={list.locationId ?? "all"}
        orders={latest}
        loaded={list.loaded}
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

        {list.waiting > 0 ? (
          <p role="status" className="bg-soft px-4 py-2 text-sm font-semibold">
            {list.waiting} new {list.waiting === 1 ? "order" : "orders"} will
            show in a moment.
          </p>
        ) : null}

        {loading ? (
          <p role="status" className="text-mut px-4 py-8 text-center">
            Loading open orders…
          </p>
        ) : list.loadError ? (
          <div className="px-4 pb-4">
            <ProblemNotice
              title="The orders could not be loaded"
              error={list.loadError}
              onRetry={list.retry}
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
                {grouped.rows.map((order, index) => (
                  <Fragment key={order.id}>
                    {index === grouped.laterFrom && (
                      <tr>
                        <th
                          scope="colgroup"
                          colSpan={6}
                          className="bg-soft text-left text-[13px]"
                        >
                          {laterHeading}
                        </th>
                      </tr>
                    )}
                    <tr data-order={order.id} className="[&>td]:align-top">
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
                        <span className="text-mut block text-[13px] empty:hidden">
                          <Source order={order} />
                        </span>
                        <span className="text-mut block text-[13px] whitespace-nowrap">
                          {ago(order.placedAt, now)}
                        </span>
                        <AskedFor words={askedWords(order)} />
                      </td>
                      <td className="whitespace-nowrap">
                        <b className="text-[15px]">{orderName(order)}</b>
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
                  </Fragment>
                ))}
              </tbody>
            </table>

            <ul
              aria-label="Open orders"
              className="m-0 list-none p-0 text-sm md:hidden"
            >
              {grouped.rows.map((order, index) => (
                <Fragment key={order.id}>
                  {index === grouped.laterFrom && (
                    <li className="bg-soft border-line border-t px-4 py-2 text-[13px] font-bold">
                      {laterHeading}
                    </li>
                  )}
                  <li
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
                      <b className="text-[15px]">{orderName(order)}</b>
                      <span className="text-mut flex flex-wrap gap-x-2.5 gap-y-0.5 text-[13px]">
                        <Kind order={order} />
                        <Source order={order} />
                        <span className="whitespace-nowrap">
                          {ago(order.placedAt, now)}
                        </span>
                      </span>
                      <AskedFor words={askedWords(order)} />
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
                </Fragment>
              ))}
            </ul>
          </>
        )}
      </Card>
    </PageMain>
  );
}

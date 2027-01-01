"use client";

import { ArrowLeftIcon, TriangleAlertIcon, WifiOffIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useState } from "react";
import type { OrderSummaryResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Button } from "@/components/admin/button";
import { Mono } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { askedFor } from "@/lib/asked-for";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { adminHref, useMyLocations } from "../locations";
import { useListParams } from "../use-list-params";
import { LiveState } from "./live-state";
import {
  ago,
  fulfillmentWords,
  isLastStep,
  isUnpaid,
  mentionsAllergy,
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

/** A guest's note. One that speaks of an allergy is the loudest thing on the row. */
function Note({ text }: { text: string }) {
  const allergy = mentionsAllergy(text);
  return (
    <p
      data-note={allergy ? "allergy" : "note"}
      className={
        allergy
          ? "bg-badtx mt-1.5 flex items-start gap-2 rounded-md px-3 py-2 text-[19px] leading-[1.3] font-extrabold text-white"
          : "bg-hl text-ink mt-1.5 rounded-md px-3 py-2 text-[19px] leading-[1.3] font-bold"
      }
    >
      {allergy ? (
        <TriangleAlertIcon
          aria-hidden="true"
          className="mt-0.5 size-6 flex-none"
        />
      ) : null}
      <span>
        {allergy ? "Allergy: " : "Note: "}
        {text}
      </span>
    </p>
  );
}

function Items({ order }: { order: OrderSummaryResponse }) {
  return (
    <>
      <ul className="m-0 grid list-none gap-1 p-0 text-[21px] leading-[1.25]">
        {(order.lines ?? []).map((line, index) => {
          const choices = (line.modifiers ?? [])
            .map((choice) => choice.choiceName)
            .filter(Boolean);
          return (
            <li key={line.lineId ?? index}>
              <b className="font-extrabold">{line.quantity} ×</b>{" "}
              <b>{line.itemName}</b>
              {choices.length > 0 ? (
                <span className="text-ink2"> · {choices.join(" · ")}</span>
              ) : null}
              {line.specialInstructions ? (
                <Note text={line.specialInstructions} />
              ) : null}
            </li>
          );
        })}
      </ul>
      {order.specialInstructions ? (
        <Note text={order.specialInstructions} />
      ) : null}
    </>
  );
}

/** The clock in the corner, in the location's own time. */
function Clock({ zone }: { zone: string | undefined }) {
  const now = useNow(10_000);
  return (
    <span className="text-[22px] font-bold tabular-nums">
      {formatDate(new Date(now).toISOString(), zone, {
        hour: "numeric",
        minute: "2-digit",
      })}
    </span>
  );
}

/**
 * The open orders for a tablet on its side in the kitchen: the same list,
 * order and rules as the orders screen, with larger text and buttons and no
 * sidebar. The last step of an order asks first, because an order never
 * moves back.
 */
export function KitchenView() {
  const { params, go } = useListParams({ filters: ["show"] });
  const keptLocation = params.filters.location;
  const show: Filter = filters.includes(params.filters.show as Filter)
    ? (params.filters.show as Filter)
    : "all";
  const list = useOpenOrders(show);
  const { latest, rows, counts, busyId, step } = list;
  const now = useNow();
  // The kitchen goes by when it should start: later orders stand apart.
  const grouped = nowThenLater(rows, now);

  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const { locations } = useMyLocations(profile);
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  function choose(locationId: string) {
    const next = new URLSearchParams(search);
    if (locationId) next.set("location", locationId);
    else next.delete("location");
    const query = next.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  const [asking, setAsking] = useState<{
    order: OrderSummaryResponse;
    step: Step;
  }>();
  function press(order: OrderSummaryResponse, next: Step) {
    if (isLastStep(next)) setAsking({ order, step: next });
    else void step(order, next);
  }

  const count = latest.length;
  return (
    <div className="dp-kitchen flex min-h-dvh flex-col">
      <header className="bg-ink text-paper flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-2.5">
        <Link
          href={adminHref("/orders", keptLocation)}
          className="text-paper inline-flex items-center gap-2 rounded-md border border-white/30 px-4 font-bold no-underline hover:bg-white/10"
        >
          <ArrowLeftIcon aria-hidden="true" className="size-5" />
          Leave kitchen view
        </Link>
        <h1 className="font-heading min-w-0 flex-1 text-[26px] leading-[1.08] font-extrabold tracking-[-0.025em]">
          Kitchen
          <span className="text-bar-mut ml-3 text-[19px] font-semibold tracking-normal">
            {list.loading ? (
              "Loading…"
            ) : (
              <>
                {count} open {count === 1 ? "order" : "orders"}
                {list.lost ? null : <span>{" · "}</span>}
                <LiveState live={list.live} lost={list.lost} />
              </>
            )}
          </span>
        </h1>
        {locations.length > 1 ? (
          <Select
            aria-label="Location"
            value={list.locationId ?? ""}
            onChange={(event) => choose(event.target.value)}
            className="w-auto max-w-[16rem] font-bold"
          >
            <option value="">All locations</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </Select>
        ) : (
          <b className="text-[19px]">{list.location?.name}</b>
        )}
        <Clock zone={list.location?.timeZone} />
      </header>

      {list.lost ? (
        <div
          role="status"
          // It stays in sight however far the list is scrolled.
          className="bg-warnbg text-warntx sticky top-0 z-10 flex items-center gap-3 px-5 py-3 text-[19px] font-bold shadow-[0_2px_6px_#0000002E]"
        >
          <WifiOffIcon aria-hidden="true" className="size-7 flex-none" />
          <p>
            Connection lost. This list may be out of date
            {list.updatedAt ? `: last updated at ${list.updatedAt}` : ""}. It
            will catch up by itself when the connection is back.
          </p>
        </div>
      ) : null}

      <main
        id="main"
        className="grid flex-1 grid-cols-[minmax(0,1fr)] content-start gap-3 p-4"
      >
        {list.failure ? (
          <ProblemNotice
            title="The order was not changed"
            error={list.failure}
            onRetry={list.clearFailure}
          />
        ) : null}
        {list.moved ? (
          <Notice tone="info" className="text-[17px]">
            <p>{list.moved}</p>
          </Notice>
        ) : null}

        <OrdersBar
          key={list.locationId ?? "all"}
          orders={latest}
          loaded={list.loaded}
        />

        <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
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
              <span className="bg-card border-line peer-checked:bg-ink peer-checked:border-ink peer-checked:text-paper peer-focus-visible:outline-accd flex min-h-[60px] items-center justify-center gap-2 rounded-md border px-5 text-[19px] font-bold whitespace-nowrap peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">
                {filterNames[filter]}{" "}
                <span className="font-medium opacity-75">{counts[filter]}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {list.waiting > 0 ? (
          <p
            role="status"
            className="bg-soft rounded-md px-4 py-3 text-[19px] font-bold"
          >
            {list.waiting} new {list.waiting === 1 ? "order" : "orders"} will
            show in a moment.
          </p>
        ) : null}

        {list.loading ? (
          <p role="status" className="text-mut py-10 text-center text-[21px]">
            Loading open orders…
          </p>
        ) : list.loadError ? (
          <ProblemNotice
            title="The orders could not be loaded"
            error={list.loadError}
            onRetry={list.retry}
          />
        ) : rows.length === 0 ? (
          <p role="status" className="text-mut py-10 text-center text-[21px]">
            {show === "all"
              ? "No open orders. New ones show here by themselves."
              : `No orders are ${filterNames[show].toLowerCase()}.`}
          </p>
        ) : (
          <ul
            aria-label="Open orders"
            className="bg-card border-line m-0 list-none rounded-lg border p-0"
            onPointerDown={list.touch}
            onPointerMove={list.touch}
            onKeyDown={list.touch}
            onFocus={list.touch}
          >
            {grouped.rows.map((order, index) => {
              const stage = stageOf(order);
              const next = nextStep(order);
              const asked = askedFor(
                order.requestedTime,
                list.zoneOf(order),
                now,
              );
              return (
                <Fragment key={order.id}>
                  {index === grouped.laterFrom && (
                    <li className="bg-soft border-line border-t px-5 py-2.5 text-[17px] font-bold first:border-t-0">
                      For later · not to start yet
                    </li>
                  )}
                  <li
                    data-order={order.id}
                    className="border-line grid items-start gap-x-5 gap-y-2 border-t px-5 py-4 first:border-t-0 lg:grid-cols-[13rem_minmax(0,1fr)_15rem]"
                  >
                    <div>
                      <Link
                        href={adminHref(`/orders/${order.id}`, keptLocation)}
                        className="inline-flex items-center underline underline-offset-4"
                      >
                        <Mono className="text-[30px] leading-none font-extrabold">
                          #{order.orderNumber}
                        </Mono>
                      </Link>
                      <p className="text-[21px] leading-[1.2] font-bold">
                        {orderName(order)}
                      </p>
                      <p className="text-ink2 text-[17px]">
                        {[
                          fulfillmentWords(order),
                          sourceWords(order),
                          ago(order.placedAt, now),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {asked && (
                        <p className="text-[19px] leading-[1.25] font-extrabold">
                          For {asked}
                        </p>
                      )}
                    </div>
                    <div className="min-w-0">
                      <Items order={order} />
                    </div>
                    <div className="grid gap-2">
                      <p className="flex flex-wrap items-center justify-between gap-2">
                        {stage ? (
                          <Chip
                            tone={stageTones[stage]}
                            className="min-h-8 px-3 text-[17px] font-bold"
                          >
                            {stageNames[stage]}
                          </Chip>
                        ) : (
                          <Chip className="text-[17px]">No longer open</Chip>
                        )}
                        <span className="text-ink2 text-[17px]">
                          {paymentWords(order)}
                          {order.payment === "CASH_DUE"
                            ? ` ${formatMoney({ amount: order.total, currency: order.currency })}`
                            : ""}
                        </span>
                      </p>
                      {next ? (
                        <Button
                          variant={stage === "new" ? "primary" : "dark"}
                          busy={busyId === order.id}
                          className="w-full px-5"
                          onClick={() => press(order, next)}
                        >
                          {next.label}
                          <span className="sr-only">
                            {" "}
                            for order {order.orderNumber}
                          </span>
                        </Button>
                      ) : isUnpaid(order) ? (
                        <p className="text-ink2 text-[17px]">
                          Waiting for the card payment. It can only wait or be
                          cancelled.
                        </p>
                      ) : null}
                    </div>
                  </li>
                </Fragment>
              );
            })}
          </ul>
        )}
      </main>

      <Dialog
        open={Boolean(asking)}
        onOpenChange={(open) => {
          if (!open) setAsking(undefined);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="dp-kitchen gap-5 rounded-lg p-6 sm:max-w-xl"
        >
          <DialogHeader>
            <DialogTitle className="font-heading text-[28px] leading-[1.1] font-extrabold tracking-[-0.025em]">
              {asking?.step.label}: order #{asking?.order.orderNumber}?
            </DialogTitle>
            <DialogDescription className="text-ink2 text-[19px]">
              {asking?.order.customerName || asking?.order.guestName
                ? `${orderName(asking.order)}’s order`
                : "This order"}{" "}
              leaves this list. An order cannot be moved back, so check the
              number first.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button className="px-5" onClick={() => setAsking(undefined)}>
              Not yet
            </Button>
            <Button
              variant="dark"
              className="px-5"
              onClick={() => {
                if (asking) void step(asking.order, asking.step);
                setAsking(undefined);
              }}
            >
              Yes, {asking?.step.label.toLowerCase()}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

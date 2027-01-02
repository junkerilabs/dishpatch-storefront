"use client";

import { useQueryClient } from "@tanstack/react-query";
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
import { formatDate } from "@/lib/format";
import { everyOrder, fullPage } from "../every-page";
import { useScreenLocation } from "../locations";
import {
  heldRows,
  isFinished,
  openStatuses,
  type Stage,
  type Step,
  sortOpen,
  stageNames,
  stageOf,
  stages,
} from "./order-rules";
import { useLiveOrders } from "./use-live-orders";

// The open orders, as the orders screen and the kitchen's tablet both show
// them: one list, one order and one set of rules, drawn two ways.

/** How often the list asks again while it is not told of each change. */
export const refreshEveryMs = 5000;
/** How often it asks all the same while it is. */
const checkEveryMs = 60_000;
/** How long after the last touch the rows stay where they are. */
export const holdForMs = 3000;
/** A press this soon after an order changed was meant for the button before. */
export const settleMs = 600;

export type Filter = "all" | Stage;
export const filters: readonly Filter[] = ["all", ...stages];
export const filterNames: Record<Filter, string> = {
  all: "All open",
  ...stageNames,
};

/** The time, ticking, so "9 min ago" stays true without a reload. */
export function useNow(everyMs = 30_000) {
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

/**
 * Every open order of the location in view, kept fresh, with the one way to
 * move an order along. `show` narrows the rows to one stage.
 */
export function useOpenOrders(show: Filter) {
  const { locationId, location, locations, ready } = useScreenLocation();
  /** The time zone an order's times are said in: its own location's. */
  const zoneOf = (order: { locationId?: string }) =>
    locations.find((one) => one.id === order.locationId)?.timeZone ??
    location?.timeZone;
  const query = { statuses: [...openStatuses], locationId, size: fullPage };
  const queries = useQueryClient();
  const refresh = () =>
    queries.invalidateQueries({ queryKey: getListOrdersQueryKey(query) });
  const followed = locationId ? [{ id: locationId }] : locations;
  const live = useLiveOrders(
    ready ? followed.flatMap(({ id }) => id ?? []) : [],
    refresh,
  );
  const orders = useListOrders(query, {
    query: {
      ...everyOrder(query),
      enabled: ready,
      refetchInterval: ({ state }) =>
        live && state.status === "success" ? checkEveryMs : refreshEveryMs,
      // Yesterday's answer is better than an empty list while it reloads.
      placeholderData: (previous) => previous,
    },
  });

  const { holding, touch } = useHold();
  const latest = sortOpen(orders.data?.data.orders ?? []);
  const [shown, setShown] = useState(latest);
  const held = holding ? heldRows(shown, latest) : undefined;
  const all = held ? held.rows : latest;
  // Remember what is on screen, to hold it still at the next touch. A held row
  // keeps its newest details, so an order that leaves does not step back.
  const key = all.map((order) => `${order.id}:${order.status}`).join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the rows
  useEffect(() => {
    setShown((rows) => (holding ? heldRows(rows, latest).rows : latest));
  }, [key, holding]);

  // When each order's button last changed, for a press that came too late.
  const changed = useRef(new Map<string, { status: string; at: number }>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the rows
  useEffect(() => {
    const before = changed.current;
    changed.current = new Map(
      all.map(({ id = "", status = "" }) => {
        const known = before.get(id);
        if (known?.status === status) return [id, known];
        return [id, { status, at: known ? Date.now() : 0 }];
      }),
    );
  }, [key]);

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
  /** The change this person made last: its new button is no surprise to them. */
  const own = useRef<string>(undefined);

  async function step(order: OrderSummaryResponse, next: Step) {
    if (!order.id || busyId) return;
    setMoved(undefined);
    setFailure(undefined);
    const already = (current: OrderSummaryResponse["status"]) => {
      const stage = stageOf({ status: current });
      setMoved(
        `Order ${order.orderNumber} was already moved on by someone else${stage ? `: it is now ${stageNames[stage].toLowerCase()}` : ""}.`,
      );
    };
    const since = Date.now() - (changed.current.get(order.id)?.at ?? 0);
    if (since < settleMs && own.current !== `${order.id}:${order.status}`)
      return already(order.status);
    setBusyId(order.id);
    try {
      // The version the change must carry. It also shows whether someone
      // else moved the order since this list was drawn.
      const fresh = await getOrder(order.id);
      if (fresh.data.status !== order.status) already(fresh.data.status);
      else {
        await changeOrderStatus(
          order.id,
          { status: next.to },
          ifMatch(etagOf(fresh)),
        );
        own.current = `${order.id}:${next.to}`;
        // The list no longer has it, and its row may be held a little longer.
        if (isFinished(next.to))
          setShown((rows) =>
            rows.map((row) =>
              row.id === order.id ? { ...row, status: next.to } : row,
            ),
          );
      }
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
  return {
    locationId,
    location,
    zoneOf,
    /** Every open order, sorted, as the backend last gave them. */
    latest,
    /** The rows to draw: filtered, and held still under a finger. */
    rows,
    counts,
    /** New orders that wait to show until the hold ends. */
    waiting: held?.waiting ?? 0,
    touch,
    step,
    busyId,
    moved,
    failure,
    clearFailure: () => setFailure(undefined),
    /** The backend cannot be reached. What is on screen may be old. */
    lost,
    /** Changes show as they happen. Otherwise the list asks every few seconds. */
    live: live && !lost,
    /** "3:04:05 PM": when the list was last the backend's own answer. */
    updatedAt: orders.dataUpdatedAt
      ? formatDate(new Date(orders.dataUpdatedAt).toISOString(), zone, {
          hour: "numeric",
          minute: "2-digit",
          second: "2-digit",
        })
      : undefined,
    loading: orders.isPending && orders.fetchStatus !== "paused",
    /** Nothing could be loaded at all. */
    loadError: orders.isError && !orders.data ? orders.error : undefined,
    retry: () => void orders.refetch(),
    /** True once the list is this location's own answer. */
    loaded: orders.isSuccess && !orders.isPlaceholderData,
  };
}

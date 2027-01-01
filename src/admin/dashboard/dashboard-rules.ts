import type {
  SalesCurrencyResponse,
  SalesTotalsResponse,
} from "@/api/generated/model";
import type { Change } from "../reports/reports-rules";

export const periods = ["today", "7", "30"] as const;
export type Period = (typeof periods)[number];
export const periodNames: Record<Period, string> = {
  today: "Today",
  "7": "7 days",
  "30": "30 days",
};

/**
 * What the numbers are compared with, in words. The backend picks the days:
 * for one day the same weekday a week before, else as many days just before,
 * and both stop at the same time of day while the range is not over.
 */
export function comparedWith(period: Period, previousFrom: string | undefined) {
  const from = new Date(`${previousFrom}T12:00:00Z`);
  if (!previousFrom || Number.isNaN(from.getTime())) return undefined;
  if (period !== "today") return `Compared with the ${period} days before`;
  return `Compared with last ${new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(from)}`;
}

/** By how many whole minutes the wait moved, as both are shown. */
export function minutesChange(
  now: number | undefined,
  before: number | undefined,
): Change | undefined {
  if (now === undefined || before === undefined) return undefined;
  const moved = Math.round(now) - Math.round(before);
  return {
    direction: moved > 0 ? "up" : moved < 0 ? "down" : "same",
    text: `${Math.abs(moved)} min`,
  };
}

/** A currency with nothing in this period and nothing in the one before. */
export const isEmpty = (totals: SalesTotalsResponse | undefined) =>
  !totals?.orders && !totals?.cancelledOrders;

/** The currencies that have something to show. They are never added up. */
export const withOrders = (currencies: SalesCurrencyResponse[] | undefined) =>
  (currencies ?? []).filter(
    (one) => !isEmpty(one.totals) || !isEmpty(one.previous),
  );

/** "6 am", "12 pm", "11 pm". */
export function hourName(hour: number | undefined) {
  if (hour === undefined || hour < 0 || hour > 23) return "";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve} ${hour < 12 ? "am" : "pm"}`;
}

/**
 * The hours to draw: from the first to the last hour that had sales, so a
 * lunch-and-dinner place does not show a night of empty bars.
 */
export function busyHours<T extends { hour?: number; orders?: number }>(
  hours: T[] | undefined,
): T[] {
  const sorted = [...(hours ?? [])].sort(
    (a, b) => (a.hour ?? 0) - (b.hour ?? 0),
  );
  const first = sorted.findIndex((hour) => (hour.orders ?? 0) > 0);
  if (first === -1) return [];
  const last = sorted.findLastIndex((hour) => (hour.orders ?? 0) > 0);
  return sorted.slice(first, last + 1);
}

export const fulfillmentName = (fulfillment: string | undefined) =>
  fulfillment === "PICKUP"
    ? "Pickup"
    : fulfillment === "DELIVERY"
      ? "Delivery"
      : fulfillment === "FOR_HERE"
        ? "For here"
        : "Other";

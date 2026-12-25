import type {
  SalesCurrencyResponse,
  SalesTotalsResponse,
} from "@/api/generated/model";

export const periods = ["today", "7", "30"] as const;
export type Period = (typeof periods)[number];
export const periodNames: Record<Period, string> = {
  today: "Today",
  "7": "7 days",
  "30": "30 days",
};

const isoDay = (date: Date) =>
  `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, "0")}-${`${date.getDate()}`.padStart(2, "0")}`;

/** The first and last day of a period that ends today. */
export function rangeOf(period: Period, today: Date) {
  const days = period === "today" ? 1 : Number(period);
  const from = new Date(today);
  from.setDate(from.getDate() - (days - 1));
  return { from: isoDay(from), to: isoDay(today) };
}

const day = (iso: string | undefined) => {
  const date = new Date(`${iso}T12:00:00`);
  return iso && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      }).format(date)
    : undefined;
};

/**
 * What the numbers are compared with, in words. The backend picks the days:
 * for one day the same weekday a week before, else as many days just before,
 * and both stop at the same time of day while the range is not over.
 */
export function comparedWith(
  period: Period,
  previousFrom: string | undefined,
  previousTo: string | undefined,
) {
  const from = day(previousFrom);
  const to = day(previousTo);
  if (!from || !to) return undefined;
  return period === "today"
    ? `Compared with ${from}, the same weekday a week before, up to the same time of day.`
    : `Compared with the ${period} days before, ${from} to ${to}, up to the same time of day.`;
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
      : "Other";

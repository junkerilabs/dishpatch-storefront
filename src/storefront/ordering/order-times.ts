import type { Location } from "@/api/generated/model";
import {
  dayLabel,
  daysBetween,
  timeLabel,
  todayIn,
} from "@/storefront/reserve/reserve-rules";
import type { Fulfillment } from "./order-plan";

/** Whether the guest may pick a later time at this location. */
export const takesLaterOrders = (location: Location | undefined) =>
  location?.scheduledOrders?.enabled === true;

/**
 * The days a later order can be for: today, then as many days ahead as the
 * location allows, never past the last day the backend names.
 */
export function orderDays(
  location: Location | undefined,
  now: Date,
  lastDate?: string,
): string[] {
  const today = todayIn(location?.timeZone, now);
  const ahead = Math.max(
    0,
    Math.min(location?.scheduledOrders?.daysAhead ?? 0, 30),
  );
  const days = daysBetween(today, lastDate ?? "9999-12-31", ahead + 1);
  return days.length > 0 ? days : [today];
}

/** "Today, 6:30 pm", "Tomorrow, 12:00 pm", where the restaurant is. */
export function requestedLabel(
  requestedTime: string,
  timeZone: string | undefined,
  now: Date,
) {
  const day = todayIn(timeZone, new Date(requestedTime));
  return `${dayLabel(day, todayIn(timeZone, now))}, ${timeLabel(requestedTime, timeZone)}`;
}

/**
 * What "as soon as possible" means here, from the location's own minutes.
 * The page names no clock time: the kitchen sets that when it takes the order.
 */
export function soonLine(
  location: Location | undefined,
  fulfillment: Fulfillment,
): string | undefined {
  const minutes =
    (fulfillment === "DELIVERY"
      ? location?.deliveryPreparationMinutes
      : location?.pickupPreparationMinutes) ?? location?.preparationMinutes;
  if (minutes === undefined || minutes <= 0) return undefined;
  return fulfillment === "DELIVERY"
    ? `Leaves the kitchen in about ${minutes} minutes`
    : `Ready in about ${minutes} minutes`;
}

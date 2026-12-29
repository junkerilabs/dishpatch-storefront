"use client";

import { useEffect, useId, useState } from "react";
import { listOrderTimes } from "@/api/generated/endpoints/order-times-controller/order-times-controller";
import type { Location } from "@/api/generated/model";
import {
  fittingPlan,
  type OrderPlan,
  useOrderPlan,
} from "@/storefront/ordering/order-plan";
import {
  orderDays,
  requestedLabel,
  takesLaterOrders,
} from "@/storefront/ordering/order-times";
import {
  dayLabel,
  timeLabel,
  todayIn,
} from "@/storefront/reserve/reserve-rules";

type Day = { day: string; times: string[] };
/** No more days than this are asked for when the menu opens. */
const mostDays = 3;

/**
 * When the order is wanted: as soon as possible, or a time the backend
 * offers for this way of getting it. Nothing shows where the location takes
 * no orders for later.
 */
export function PlanTime({
  location,
  plan,
  onPlan,
  className = "",
}: {
  location: Location | undefined;
  plan: OrderPlan;
  onPlan: (plan: OrderPlan) => void;
  className?: string;
}) {
  const { fulfillment, requestedTime } = plan;
  const later = takesLaterOrders(location);
  const [now] = useState(() => new Date());
  const zone = location?.timeZone;
  const today = todayIn(zone, now);
  const [days, setDays] = useState<Day[]>([]);
  const locationId = location?.id;
  const ahead = location?.scheduledOrders?.daysAhead ?? 0;

  useEffect(() => {
    if (!later || !locationId) return;
    let live = true;
    const wanted = orderDays(
      { timeZone: zone, scheduledOrders: { enabled: true, daysAhead: ahead } },
      now,
    ).slice(0, mostDays);
    Promise.all(
      wanted.map((day) =>
        listOrderTimes(locationId, { fulfillment, date: day }).then(
          ({ data }) => ({ day, times: data.times ?? [] }),
          // A day that cannot be read is left out; the rest still show.
          () => ({ day, times: [] }),
        ),
      ),
    ).then((all) => {
      if (live) setDays(all.filter((one) => one.times.length > 0));
    });
    return () => {
      live = false;
    };
  }, [later, locationId, fulfillment, zone, ahead, now]);

  if (!later) return null;
  const minutes = readyMinutes(location, fulfillment);
  const known = days.some((one) => one.times.includes(requestedTime ?? ""));
  return (
    <label
      className={`flex min-h-[52px] min-w-0 max-w-full items-center gap-3 rounded-button border border-line bg-card pl-4 font-bold ${className}`}
    >
      {fulfillment === "DELIVERY" ? "Delivery time" : "Pickup time"}
      <select
        className="min-h-[50px] min-w-0 flex-1 cursor-pointer rounded-button border-0 bg-transparent pr-3 font-bold text-[16px] text-ink"
        value={requestedTime ?? ""}
        onChange={(event) =>
          onPlan({
            fulfillment,
            couponCode: plan.couponCode,
            ...(event.target.value
              ? { requestedTime: event.target.value }
              : {}),
          })
        }
      >
        <option value="">
          As soon as possible
          {minutes && minutes > 0 ? ` · ${minutes} min` : ""}
        </option>
        {/* A time chosen at checkout can be further ahead than these days. */}
        {requestedTime && !known && (
          <option value={requestedTime}>
            {requestedLabel(requestedTime, zone, now)}
          </option>
        )}
        {days.map(({ day, times }) => (
          <optgroup key={day} label={dayLabel(day, today)}>
            {times.map((time) => (
              <option key={time} value={time}>
                {dayLabel(day, today)}, {timeLabel(time, zone)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

/** How long the kitchen needs for this way of getting the order. */
export const readyMinutes = (
  location: Location | undefined,
  fulfillment: OrderPlan["fulfillment"],
) =>
  (fulfillment === "DELIVERY"
    ? location?.deliveryPreparationMinutes
    : location?.pickupPreparationMinutes) ?? location?.preparationMinutes;

/**
 * Above the menu: pickup or delivery, and when. The choice is the order's
 * plan, which the cart and checkout read. Every time offered comes from the
 * backend. A delivery's address is asked for in the order details pop-up,
 * and again at checkout.
 */
export function MenuPlan({ location }: { location: Location | undefined }) {
  const id = useId();
  const stored = useOrderPlan(location?.id);
  const offers = {
    pickup: location?.acceptsPickup !== false,
    delivery: location?.acceptsDelivery === true,
  };
  const plan = fittingPlan(stored.plan, offers);
  const { fulfillment } = plan;
  const later = takesLaterOrders(location);
  const both = offers.pickup && offers.delivery;
  if (!both && !later) return null;
  return (
    <div className="mt-5 flex flex-wrap items-stretch gap-2.5">
      {both && (
        <fieldset className="m-0 grid min-w-0 grid-cols-2 gap-1 rounded-button border-0 bg-band p-1">
          <legend className="sr-only">Pickup or delivery</legend>
          {(["PICKUP", "DELIVERY"] as const).map((way) => (
            <label
              key={way}
              className="grid min-h-[44px] cursor-pointer place-items-center rounded-button px-5 font-bold has-checked:bg-ink has-checked:text-page has-focus-visible:outline-2 has-focus-visible:outline-ink has-focus-visible:outline-offset-2"
            >
              <input
                type="radio"
                name={`${id}-way`}
                className="sr-only"
                checked={fulfillment === way}
                onChange={() =>
                  // A time offered for pickup may not be offered for delivery.
                  stored.set({ fulfillment: way, couponCode: plan.couponCode })
                }
              />
              {way === "PICKUP" ? "Pickup" : "Delivery"}
            </label>
          ))}
        </fieldset>
      )}
      <PlanTime location={location} plan={plan} onPlan={stored.set} />
    </div>
  );
}

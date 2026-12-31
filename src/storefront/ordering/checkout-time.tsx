"use client";

import { Clock } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { listOrderTimes } from "@/api/generated/endpoints/order-times-controller/order-times-controller";
import type { Location } from "@/api/generated/model";
import {
  dayLabel,
  timeLabel,
  todayIn,
} from "@/storefront/reserve/reserve-rules";
import { coError, coInput, coLabel, coLink, Fact } from "./checkout-frame";
import type { OrderPlan } from "./order-plan";
import {
  orderDays,
  requestedLabel,
  soonLine,
  takesLaterOrders,
} from "./order-times";

type Times =
  | { status: "asking" }
  | { status: "listed"; times: string[]; lastDate?: string }
  | { status: "failed" };

/**
 * When the order is for: as soon as possible, or a time the location offers.
 * Every time in the list comes from the backend; the page offers no other.
 */
export function OrderTime({
  location,
  plan,
  onPlan,
  now,
}: {
  location: Location | undefined;
  plan: OrderPlan;
  onPlan: (plan: OrderPlan) => void;
  now: Date;
}) {
  const id = useId();
  const later = takesLaterOrders(location);
  const zone = location?.timeZone;
  const today = todayIn(zone, now);
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(today);
  const [times, setTimes] = useState<Times>({ status: "asking" });
  const locationId = location?.id;
  const { fulfillment, requestedTime } = plan;

  useEffect(() => {
    if (!open || !locationId) return;
    let live = true;
    setTimes({ status: "asking" });
    listOrderTimes(locationId, { fulfillment, date: day })
      .then(({ data }) => {
        if (live)
          setTimes({
            status: "listed",
            times: data.times ?? [],
            lastDate: data.lastDate,
          });
      })
      .catch(() => {
        if (live) setTimes({ status: "failed" });
      });
    return () => {
      live = false;
    };
  }, [open, locationId, fulfillment, day]);

  const days = orderDays(
    location,
    now,
    times.status === "listed" ? times.lastDate : undefined,
  );
  const soon = soonLine(location, fulfillment);
  return (
    <div className="grid gap-3">
      <Fact
        icon={<Clock size={18} />}
        title={
          requestedTime
            ? requestedLabel(requestedTime, zone, now)
            : "As soon as possible"
        }
        detail={
          requestedTime
            ? fulfillment === "DELIVERY"
              ? "Scheduled delivery"
              : "Scheduled pickup"
            : soon
        }
        action={
          later && (
            <button
              type="button"
              className={coLink}
              aria-expanded={open}
              aria-controls={`${id}-when`}
              onClick={() => {
                // A time already chosen is shown on its own day.
                const chosen =
                  requestedTime && todayIn(zone, new Date(requestedTime));
                if (!open && chosen && days.includes(chosen)) setDay(chosen);
                setOpen(!open);
              }}
            >
              Change <span className="sr-only">the time</span>
            </button>
          )
        }
      />
      {later && open && (
        <div
          id={`${id}-when`}
          className="grid gap-3 rounded-[calc(var(--sf-r)*0.5)] border border-line p-3.5"
        >
          <div className="grid grid-cols-2 gap-3">
            <label className={coLabel}>
              Day
              <select
                className={coInput}
                value={day}
                onChange={(event) => setDay(event.target.value)}
              >
                {days.map((one) => (
                  <option key={one} value={one}>
                    {dayLabel(one, today)}
                  </option>
                ))}
              </select>
            </label>
            <label className={coLabel}>
              Time
              <select
                className={coInput}
                disabled={times.status !== "listed" || times.times.length === 0}
                value={
                  times.status === "listed" &&
                  requestedTime &&
                  times.times.includes(requestedTime)
                    ? requestedTime
                    : ""
                }
                onChange={(event) => {
                  if (!event.target.value) return;
                  onPlan({ ...plan, requestedTime: event.target.value });
                  setOpen(false);
                }}
              >
                <option value="">
                  {times.status === "asking"
                    ? "Loading times…"
                    : times.status === "listed" && times.times.length > 0
                      ? "Choose a time"
                      : "No times"}
                </option>
                {times.status === "listed" &&
                  times.times.map((time) => (
                    <option key={time} value={time}>
                      {timeLabel(time, zone)}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <div role="status" className="empty:hidden">
            {times.status === "listed" && times.times.length === 0 && (
              <p className="m-0 text-[14px] text-quiet">
                No times are open that day. Try another day.
              </p>
            )}
            {times.status === "failed" && (
              <p className={coError}>
                We could not load the times just now. Please try again.
              </p>
            )}
          </div>
          {requestedTime && (
            <button
              type="button"
              className={`${coLink} justify-self-start`}
              onClick={() => {
                onPlan({ fulfillment, couponCode: plan.couponCode });
                setOpen(false);
              }}
            >
              Order for as soon as possible instead
            </button>
          )}
        </div>
      )}
    </div>
  );
}

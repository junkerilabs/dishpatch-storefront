"use client";

import { useState } from "react";
import { listOrderTimes } from "@/api/generated/endpoints/order-times-controller/order-times-controller";
import type { Location } from "@/api/generated/model";
import { PickDayTime } from "@/components/pick-day-time";
import { useOpenDays } from "@/lib/open-days";
import { todayIn } from "@/storefront/reserve/reserve-rules";
import type { OrderPlan } from "./order-plan";
import { orderDays } from "./order-times";

/**
 * The calendar and the times an order for later can have. Every time comes
 * from the backend; the page offers no other. Give it a `key` of the way the
 * order goes: pickup and delivery have times of their own.
 */
export function PickOrderTime({
  location,
  plan,
  onPick,
  now,
}: {
  location: Location & { id: string };
  plan: OrderPlan;
  onPick: (requestedTime: string) => void;
  now: Date;
}) {
  const { fulfillment, requestedTime } = plan;
  const zone = location.timeZone;
  const [lastDate, setLastDate] = useState<string>();
  const days = orderDays(location, now, lastDate);
  const open = useOpenDays({
    first: days[0],
    last: days[days.length - 1],
    start: requestedTime && todayIn(zone, new Date(requestedTime)),
    read: async (date) => {
      const { data } = await listOrderTimes(location.id, { fulfillment, date });
      setLastDate(data.lastDate);
      return data.times ?? [];
    },
  });
  return (
    <PickDayTime
      open={open}
      today={todayIn(zone, now)}
      timeZone={zone}
      value={requestedTime}
      onPick={onPick}
    />
  );
}

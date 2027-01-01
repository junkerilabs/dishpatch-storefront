"use client";

import { Clock } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { Location } from "@/api/generated/model";
import { coLink, Fact } from "./checkout-frame";
import type { OrderPlan } from "./order-plan";
import { requestedLabel, soonLine, takesLaterOrders } from "./order-times";
import { PickOrderTime } from "./pick-order-time";

/**
 * When the order is for: as soon as possible, or a time the location offers,
 * picked on a calendar.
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
  const [open, setOpen] = useState(false);
  const { fulfillment, requestedTime } = plan;
  const change = useRef<HTMLButtonElement>(null);
  /** Takes the choice, and gives the keyboard its place back. */
  const choose = (next: OrderPlan) => {
    onPlan(next);
    setOpen(false);
    change.current?.focus();
  };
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
              ref={change}
              type="button"
              className={coLink}
              aria-expanded={open}
              aria-controls={`${id}-when`}
              onClick={() => setOpen(!open)}
            >
              Change <span className="sr-only">the time</span>
            </button>
          )
        }
      />
      {later && open && location?.id && (
        <div
          id={`${id}-when`}
          className="grid gap-4 rounded-[calc(var(--sf-r)*0.5)] border border-line p-3.5 *:min-w-0"
        >
          <PickOrderTime
            key={fulfillment}
            location={{ ...location, id: location.id }}
            plan={plan}
            now={now}
            onPick={(time) => choose({ ...plan, requestedTime: time })}
          />
          {requestedTime && (
            <button
              type="button"
              className={`${coLink} justify-self-start`}
              onClick={() =>
                choose({ fulfillment, couponCode: plan.couponCode })
              }
            >
              Order for as soon as possible instead
            </button>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import type { Location } from "@/api/generated/model";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { coLink } from "@/storefront/ordering/checkout-frame";
import {
  fittingPlan,
  type OrderPlan,
  useOrderPlan,
} from "@/storefront/ordering/order-plan";
import {
  requestedLabel,
  takesLaterOrders,
} from "@/storefront/ordering/order-times";
import { PickOrderTime } from "@/storefront/ordering/pick-order-time";
import { SheetClose, sheetTitle } from "@/storefront/sheet-close";

/**
 * When the order is wanted: as soon as possible, or a time picked on a
 * calendar. Nothing shows where the location takes no orders for later.
 */
function PlanTime({
  location,
  plan,
  onPlan,
}: {
  location: Location | undefined;
  plan: OrderPlan;
  onPlan: (plan: OrderPlan) => void;
}) {
  const { fulfillment, requestedTime } = plan;
  const [now] = useState(() => new Date());
  const [open, setOpen] = useState(false);
  if (!location?.id || !takesLaterOrders(location)) return null;
  const minutes = readyMinutes(location, fulfillment);
  const name = fulfillment === "DELIVERY" ? "Delivery time" : "Pickup time";
  const choose = (next: OrderPlan) => {
    onPlan(next);
    setOpen(false);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className="flex min-h-[52px] min-w-0 max-w-full cursor-pointer flex-wrap items-center gap-x-3 rounded-button border border-line bg-card px-4 text-left font-bold text-ink">
        <span>{name}</span>{" "}
        <span className="flex min-w-0 items-center gap-2">
          <span data-plan-time>
            {requestedTime
              ? requestedLabel(requestedTime, location.timeZone, now)
              : `As soon as possible${minutes && minutes > 0 ? ` · ${minutes} min` : ""}`}
          </span>
          <ChevronDown aria-hidden size={18} className="shrink-0" />
        </span>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-(--sf-r) bg-card p-0 text-[16px] text-ink sm:max-w-[480px] md:max-w-[680px]"
      >
        <div className="border-line border-b px-[22px] py-[18px] pr-16">
          <DialogTitle className={`${sheetTitle} text-[28px]`}>
            {name}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Pick a day on the calendar, then one of its times.
          </DialogDescription>
        </div>
        <div className="grid gap-4 overflow-y-auto p-[22px] *:min-w-0">
          <PickOrderTime
            location={{ ...location, id: location.id }}
            plan={plan}
            now={now}
            onPick={(time) => choose({ ...plan, requestedTime: time })}
          />
          {requestedTime && (
            <button
              type="button"
              className={`${coLink} min-h-11 justify-self-start`}
              onClick={() =>
                choose({ fulfillment, couponCode: plan.couponCode })
              }
            >
              Order for as soon as possible instead
            </button>
          )}
        </div>
        <SheetClose plain />
      </DialogContent>
    </Dialog>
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

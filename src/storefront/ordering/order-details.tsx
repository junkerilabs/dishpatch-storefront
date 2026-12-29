"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { Location } from "@/api/generated/model";
import { useSession } from "@/api/session";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";
import { PlanTime, readyMinutes } from "@/storefront/menu/menu-plan";
import { Icon } from "@/storefront/sections/icons";
import { SheetClose, sheetTitle } from "@/storefront/sheet-close";
import { addressLine } from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";
import { dayLabel, timeLabel, todayIn } from "../reserve/reserve-rules";
import { DeliveryAddress } from "./checkout-delivery";
import { coError, coLink, Fact } from "./checkout-frame";
import { useDeliveryPlace } from "./delivery-place";
import { type Fulfillment, fittingPlan, useOrderPlan } from "./order-plan";
import { takesLaterOrders } from "./order-times";

const ways = { pickup: "PICKUP", delivery: "DELIVERY" } as const;

/**
 * The order details pop-up on the menu: pickup or delivery, the location,
 * an address for delivery, and when. A guest learns here, before filling the
 * cart, whether the restaurant delivers to them and what it costs. A link
 * with `?order=pickup` or `?order=delivery` opens it; so does the line it
 * draws above the menu. The cart's own page holds it too, for "Change".
 */
export function OrderDetails({
  location,
  restaurant,
  manyLocations,
  mapsKey,
  inCart = false,
}: {
  location: Location | undefined;
  restaurant: string;
  manyLocations: boolean;
  /** Google Maps' browser key, where the restaurant's settings hold one. */
  mapsKey?: string;
  /** On the cart's page the order has started: the buttons say so. */
  inCart?: boolean;
}) {
  const id = useId();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const session = useSession();
  const stored = useOrderPlan(location?.id);
  const kept = useDeliveryPlace(location?.id);
  const offers = {
    pickup: location?.acceptsPickup !== false,
    delivery: location?.acceptsDelivery === true,
  };
  const plan = fittingPlan(stored.plan, offers);
  const delivery = plan.fulfillment === "DELIVERY";
  const [open, setOpen] = useState(false);
  const [missing, setMissing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  // `?order=` opens the pop-up on the way the guest pressed, if it is offered.
  const asked = params.get("order");
  const openFor = useRef((_way: keyof typeof ways) => {});
  openFor.current = (way) => {
    // Asking for the way the order already goes keeps its time.
    if (
      (way === "delivery" ? offers.delivery : offers.pickup) &&
      plan.fulfillment !== ways[way]
    )
      stored.set({ fulfillment: ways[way], couponCode: plan.couponCode });
    setOpen(true);
    // Once is enough: Back and a reload do not open it again.
    const rest = new URLSearchParams(params);
    rest.delete("order");
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  };
  useEffect(() => {
    if (asked === "pickup" || asked === "delivery") openFor.current(asked);
  }, [asked]);

  if (!location?.id || (!offers.pickup && !offers.delivery)) return null;

  const switchTo = (way: Fulfillment) => {
    setMissing(false);
    // A time offered for pickup may not be offered for delivery.
    stored.set({ fulfillment: way, couponCode: plan.couponCode });
  };
  const place = delivery ? kept.place : undefined;
  const minutes = readyMinutes(location, plan.fulfillment);
  const zone = location.timeZone;
  const when = plan.requestedTime
    ? `${dayLabel(todayIn(zone, new Date(plan.requestedTime)), todayIn(zone, new Date()))}, ${timeLabel(plan.requestedTime, zone)}`
    : "As soon as possible";
  const fee = formatMoney(place?.fee ?? {});
  const minimum = formatMoney(place?.minimum ?? {});
  const street = place?.address.line1;

  function start() {
    if (delivery && !place) {
      setMissing(true);
      return;
    }
    setOpen(false);
  }

  return (
    <>
      {/* Only delivery has something to say above the menu: where to. */}
      {delivery && (
        <p className="mt-3 mb-0 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-panel bg-band px-4 py-3 text-[15px]">
          {place ? (
            <span>
              <b>Delivering to {street}.</b>
              {fee && ` Delivery fee ${fee}.`}
              {minimum && ` Smallest order ${minimum}.`}
            </span>
          ) : (
            <span>
              <b>Delivery:</b> check that we deliver to your address, and what
              it costs.
            </span>
          )}
          <button
            ref={opener}
            type="button"
            className={`${coLink} min-h-11 text-[15px]`}
            onClick={() => setOpen(true)}
          >
            {place ? "Change address" : "Add your address"}
          </button>
        </p>
      )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setMissing(false);
        }}
      >
        <DialogContent
          showCloseButton={false}
          finalFocus={opener}
          className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-(--sf-r) bg-card p-0 text-[16px] text-ink sm:max-w-[480px]"
        >
          <div className="border-line border-b px-[22px] py-[18px] pr-16">
            <DialogTitle className={`${sheetTitle} text-[28px]`}>
              Order details
            </DialogTitle>
            <DialogDescription className="sr-only">
              Choose pickup or delivery, and when you would like your order.
            </DialogDescription>
          </div>
          {/* Nothing in here may be wider than the pop-up: a field set is as
              wide as its content unless told otherwise. */}
          <div className="@container grid gap-5 overflow-y-auto p-[22px] *:min-w-0">
            {offers.pickup && offers.delivery && (
              <fieldset className="m-0 grid min-w-0 grid-cols-2 gap-1 rounded-button border-0 bg-band p-1">
                <legend className="sr-only">Pickup or delivery</legend>
                {(["PICKUP", "DELIVERY"] as const).map((way) => (
                  <label
                    key={way}
                    className="relative grid min-h-[46px] min-w-0 cursor-pointer place-items-center rounded-button px-2 font-bold has-checked:bg-ink has-checked:text-page has-focus-visible:outline-2 has-focus-visible:outline-ink has-focus-visible:outline-offset-2"
                  >
                    <input
                      type="radio"
                      name={`${id}-way`}
                      className="sr-only"
                      checked={plan.fulfillment === way}
                      onChange={() => switchTo(way)}
                    />
                    {way === "PICKUP" ? "Pickup" : "Delivery"}
                  </label>
                ))}
              </fieldset>
            )}
            <Fact
              icon={<Icon name="pin" size={20} />}
              title={
                location.name && location.name !== restaurant
                  ? `${restaurant} · ${location.name}`
                  : restaurant
              }
              detail={
                delivery
                  ? `Delivered from ${addressLine(location) ?? "this location"}`
                  : addressLine(location)
              }
              action={
                manyLocations && pages.locate ? (
                  <a
                    href={pages.locate}
                    className="inline-flex min-h-11 items-center font-bold text-[14px] text-ink"
                  >
                    Change
                  </a>
                ) : undefined
              }
            />
            {delivery && (
              <DeliveryAddress
                locationId={location.id}
                countryCode={location.address?.countryCode}
                signedIn={session.status === "signedIn"}
                place={place}
                onPlace={(next) => {
                  if (next) setMissing(false);
                  kept.set(next);
                }}
                onInstructions={() => {}}
                onPickup={offers.pickup ? () => switchTo("PICKUP") : undefined}
                mapsKey={mapsKey}
                start={kept.place?.address}
              />
            )}
            <div className="grid gap-2.5">
              <p className="m-0 font-bold">When would you like it?</p>
              <PlanTime
                location={location}
                plan={plan}
                onPlan={stored.set}
                className="w-full"
              />
              {/* Where no later time can be picked, the one answer is written out. */}
              {!takesLaterOrders(location) && (
                <p className="m-0 text-[15px] text-quiet">
                  <b className="text-ink">As soon as possible.</b>
                  {minutes && minutes > 0
                    ? ` ${delivery ? "On its way" : "Ready"} in about ${minutes} minutes.`
                    : ""}
                </p>
              )}
            </div>
          </div>
          <div className="grid gap-2 border-line border-t px-[22px] py-3.5 *:min-w-0">
            <p role="alert" className={`${coError} empty:hidden`}>
              {missing
                ? "Check your delivery address first, or switch to pickup."
                : ""}
            </p>
            <button
              type="button"
              onClick={start}
              className="sf-btn cursor-pointer flex-wrap justify-between gap-x-4 gap-y-0 whitespace-normal border-0 bg-brand py-2 text-on-brand"
            >
              <span>{inCart ? "Update order" : "Start order"}</span>
              <span>{when}</span>
            </button>
            {!inCart && (
              <button
                type="button"
                className={`${coLink} min-h-11 justify-self-center`}
                onClick={() => setOpen(false)}
              >
                Just looking? See the menu first
              </button>
            )}
          </div>
          <SheetClose plain />
        </DialogContent>
      </Dialog>
    </>
  );
}

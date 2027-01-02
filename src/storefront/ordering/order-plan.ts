"use client";

import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";
import type { Location } from "@/api/generated/model";

// How the guest wants this order: collected or brought, now or at a time.
// Kept for the visit only, per location, so the menu, the cart and checkout
// agree. It holds no address and nothing about the guest.
const planSchema = z.object({
  fulfillment: z.enum(["PICKUP", "DELIVERY"]),
  /** An instant the backend offered, or nothing for as soon as possible. */
  requestedTime: z.iso.datetime({ offset: true }).optional(),
  /** A promo code the guest applied, in the cart or at checkout. */
  couponCode: z.string().min(1).max(50).optional(),
});
export type OrderPlan = z.infer<typeof planSchema>;
export type Fulfillment = OrderPlan["fulfillment"];

const pickup: OrderPlan = { fulfillment: "PICKUP" };
export const planKey = (locationId: string) => `dishpatch.plan.${locationId}`;

export function readPlan(text: string | null): OrderPlan {
  if (!text) return pickup;
  try {
    const plan = planSchema.safeParse(JSON.parse(text));
    return plan.success ? plan.data : pickup;
  } catch {
    return pickup;
  }
}

/** What the location offers now, for `fittingPlan`. */
export const offersOf = (location: Location | undefined) => ({
  pickup: location?.acceptsPickup !== false,
  delivery: location?.acceptsDelivery === true,
  later: location?.scheduledOrders?.enabled === true,
});

/**
 * The plan that fits what the location offers: a location that only
 * delivers gets a delivery, and one that only hands over gets a pickup. A time
 * kept from earlier is let go once it has passed, and where the location
 * takes no later orders any more.
 */
export function fittingPlan(
  kept: OrderPlan,
  offers: ReturnType<typeof offersOf>,
  now = Date.now(),
): OrderPlan {
  const { requestedTime, ...rest } = kept;
  const plan =
    requestedTime && (!offers.later || Date.parse(requestedTime) <= now)
      ? rest
      : kept;
  if (plan.fulfillment === "DELIVERY" && !offers.delivery)
    return offers.pickup
      ? { fulfillment: "PICKUP", couponCode: plan.couponCode }
      : plan;
  if (plan.fulfillment === "PICKUP" && !offers.pickup && offers.delivery)
    return { fulfillment: "DELIVERY", couponCode: plan.couponCode };
  return plan;
}

const listeners = new Set<() => void>();
let lastKey: string | undefined;
let lastText: string | null = null;
let lastPlan: OrderPlan = pickup;
function snapshot(key: string | undefined): OrderPlan {
  if (!key) return pickup;
  let text: string | null = null;
  try {
    text = sessionStorage.getItem(key);
  } catch {
    // Storage is switched off: the plan lasts as long as the page.
    return key === lastKey ? lastPlan : pickup;
  }
  if (key !== lastKey || text !== lastText) {
    lastKey = key;
    lastText = text;
    lastPlan = readPlan(text);
  }
  return lastPlan;
}
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function useOrderPlan(locationId: string | undefined) {
  const key = locationId ? planKey(locationId) : undefined;
  const plan = useSyncExternalStore(
    subscribe,
    () => snapshot(key),
    () => pickup,
  );
  const set = useCallback(
    (change: OrderPlan | ((now: OrderPlan) => OrderPlan)) => {
      if (!key) return;
      const next =
        typeof change === "function" ? change(snapshot(key)) : change;
      const text = JSON.stringify(next);
      try {
        sessionStorage.setItem(key, text);
      } catch {
        lastKey = key;
        lastText = null;
        lastPlan = next;
      }
      for (const listener of listeners) listener();
    },
    [key],
  );
  return { plan, set };
}

"use client";

import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";
import type { DeliveryPlace } from "./checkout-delivery";

// The address a guest had checked for delivery, with what the location said
// it costs. Kept for the visit only, in this tab, so the address typed on the
// menu is the one checkout starts with. The location checks it again there,
// and once more when the order is priced: nothing here is trusted.
const money = z
  .object({ amount: z.string().optional(), currency: z.string().optional() })
  .optional();
const placeSchema = z.object({
  address: z.object({
    line1: z.string().min(1).max(200),
    line2: z.string().max(200).optional(),
    city: z.string().min(1).max(100),
    region: z.string().min(1).max(100),
    postalCode: z.string().min(1).max(20),
    countryCode: z.string().max(2),
  }),
  fee: money,
  minimum: money,
});

export const placeKey = (locationId: string) =>
  `dishpatch.delivery.${locationId}`;

export function readPlace(text: string | null): DeliveryPlace | undefined {
  if (!text) return undefined;
  try {
    const place = placeSchema.safeParse(JSON.parse(text));
    return place.success ? place.data : undefined;
  } catch {
    return undefined;
  }
}

const listeners = new Set<() => void>();
let lastKey: string | undefined;
let lastText: string | null = null;
let lastPlace: DeliveryPlace | undefined;
function snapshot(key: string | undefined): DeliveryPlace | undefined {
  if (!key) return undefined;
  let text: string | null = null;
  try {
    text = sessionStorage.getItem(key);
  } catch {
    // Storage is switched off: the address lasts as long as the page.
    return key === lastKey ? lastPlace : undefined;
  }
  if (key !== lastKey || text !== lastText) {
    lastKey = key;
    lastText = text;
    lastPlace = readPlace(text);
  }
  return lastPlace;
}
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** The checked delivery address of this visit, for one location. */
export function useDeliveryPlace(locationId: string | undefined) {
  const key = locationId ? placeKey(locationId) : undefined;
  const place = useSyncExternalStore(
    subscribe,
    () => snapshot(key),
    () => undefined,
  );
  const set = useCallback(
    (next: DeliveryPlace | undefined) => {
      if (!key) return;
      try {
        if (next) sessionStorage.setItem(key, JSON.stringify(next));
        else sessionStorage.removeItem(key);
      } catch {
        lastKey = key;
        lastText = null;
        lastPlace = next;
      }
      for (const listener of listeners) listener();
    },
    [key],
  );
  return { place, set };
}

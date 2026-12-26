"use client";

import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";
import { useSession } from "@/api/session";
import type { DeliveryPlace } from "./checkout-delivery";

// The address a guest had checked for delivery, with what the location said
// it costs. Kept for the visit only, in this tab, so the address typed on the
// menu is the one checkout starts with. The location checks it again there,
// and once more when the order is priced: nothing here is trusted.
//
// An address kept while a customer was signed in may be one from their
// account. It carries that customer's id and is shown to nobody else: not to
// a guest after sign-out, and not to the next customer in this tab. It is
// also dropped at sign-out and once the order is placed.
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
  /** The signed-in customer it was kept for. A guest's has none. */
  owner: z.string().min(1).max(100).optional(),
});
type Kept = z.infer<typeof placeSchema>;

export const placeKey = (locationId: string) =>
  `dishpatch.delivery.${locationId}`;

export function readPlace(text: string | null): Kept | undefined {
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
let lastPlace: Kept | undefined;
function snapshot(key: string | undefined): Kept | undefined {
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

/** Drops every kept address: at sign-out, and when an order is placed. */
export function forgetPlaces() {
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith("dishpatch.delivery.")) sessionStorage.removeItem(key);
  } catch {
    // Storage is switched off: only the copy below exists.
  }
  lastKey = undefined;
  lastText = null;
  lastPlace = undefined;
  for (const listener of listeners) listener();
}

/** The checked delivery address of this visit, for one location. */
export function useDeliveryPlace(locationId: string | undefined) {
  const key = locationId ? placeKey(locationId) : undefined;
  const session = useSession();
  const customer =
    session.status === "signedIn" ? session.profile.id : undefined;
  const kept = useSyncExternalStore(
    subscribe,
    () => snapshot(key),
    () => undefined,
  );
  // A guest's address is anyone's to carry on with, also after signing in.
  // A customer's is theirs alone.
  const mine = kept && (!kept.owner || kept.owner === customer);
  const place: DeliveryPlace | undefined = mine
    ? { address: kept.address, fee: kept.fee, minimum: kept.minimum }
    : undefined;
  const set = useCallback(
    (next: DeliveryPlace | undefined) => {
      if (!key) return;
      const keep: Kept | undefined = next && {
        ...next,
        ...(customer ? { owner: customer } : {}),
      };
      try {
        if (keep) sessionStorage.setItem(key, JSON.stringify(keep));
        else sessionStorage.removeItem(key);
      } catch {
        lastKey = key;
        lastText = null;
        lastPlace = keep;
      }
      for (const listener of listeners) listener();
    },
    [key, customer],
  );
  return { place, set };
}

"use client";

import type { OrderResponse } from "@/api/generated/model";

// What must survive a reload in the middle of checkout: the key of the
// order being placed, so a second press or a retry cannot make a second
// order, and the placed order waiting for its payment. Kept for the tab
// only. The placed order is kept without the guest's details.

const attemptKey = "dishpatch.checkout.attempt";
const placedKey = "dishpatch.checkout.placed";

const read = <T>(key: string): T | undefined => {
  try {
    const text = sessionStorage.getItem(key);
    return text ? (JSON.parse(text) as T) : undefined;
  } catch {
    return undefined;
  }
};
const write = (key: string, value: unknown) => {
  try {
    if (value === undefined) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is switched off: the attempt lasts as long as the page.
  }
};

let memory: { body: string; key: string } | undefined;

/** The same order body gets the same key, also after a reload. */
export function idempotencyKeyFor(order: unknown): string {
  const body = JSON.stringify(order);
  const kept = read<{ body: string; key: string }>(attemptKey) ?? memory;
  if (kept?.body === body && typeof kept.key === "string") return kept.key;
  memory = { body, key: crypto.randomUUID() };
  write(attemptKey, memory);
  return memory.key;
}

export type PlacedOrder = Pick<
  OrderResponse,
  "id" | "orderNumber" | "payment" | "totals" | "fulfillment"
> & {
  /** What the guest was shown as the total before the order was placed. */
  quotedTotal?: string;
};

/** Called when the order exists: the attempt is over and the order is kept. */
export function keepPlacedOrder(order: OrderResponse, quotedTotal?: string) {
  memory = undefined;
  write(attemptKey, undefined);
  const placed: PlacedOrder = {
    id: order.id,
    orderNumber: order.orderNumber,
    payment: order.payment,
    totals: order.totals,
    fulfillment: order.fulfillment,
    quotedTotal,
  };
  write(placedKey, placed);
  return placed;
}

export const placedOrder = () => read<PlacedOrder>(placedKey);
export const forgetPlacedOrder = () => write(placedKey, undefined);

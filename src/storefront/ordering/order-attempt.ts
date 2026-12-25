"use client";

import type { OrderResponse } from "@/api/generated/model";

// What must survive a reload in the middle of checkout: the key of the
// order being placed, so a second press or a retry cannot make a second
// order, and the placed order waiting for its payment. Kept for the tab
// only, and never with the guest's details: the attempt is kept as a digest
// of the order, and the placed order without its guest.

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

type Attempt = { digest: string; key: string; at: number };

/** An attempt older than this is over: a new press is a new order. */
export const attemptKeptForMs = 30 * 60 * 1000;
let memory: Attempt | undefined;

/** A SHA-256 of the order, so the order itself is never written down. */
async function digestOf(order: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(order));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/** The same order gets the same key, also after a reload. */
export async function idempotencyKeyFor(order: unknown): Promise<string> {
  const digest = await digestOf(order);
  const kept = read<Attempt>(attemptKey) ?? memory;
  if (
    kept?.digest === digest &&
    typeof kept.key === "string" &&
    Date.now() - kept.at < attemptKeptForMs
  )
    return kept.key;
  memory = { digest, key: crypto.randomUUID(), at: Date.now() };
  write(attemptKey, memory);
  return memory.key;
}

/** The order was refused outright, or it exists: the attempt is over. */
export function forgetAttempt() {
  memory = undefined;
  write(attemptKey, undefined);
}

export type PlacedOrder = Pick<
  OrderResponse,
  "id" | "orderNumber" | "payment" | "totals" | "fulfillment" | "guestToken"
> & {
  /** What the guest was shown as the total before the order was placed. */
  quotedTotal?: string;
  /** The backend's wording about a credit card surcharge, when there is one. */
  surchargeNote?: string;
};

/** Called when the order exists: the attempt is over and the order is kept. */
export function keepPlacedOrder(
  order: OrderResponse,
  quotedTotal?: string,
  surchargeNote?: string,
) {
  forgetAttempt();
  const placed: PlacedOrder = {
    id: order.id,
    orderNumber: order.orderNumber,
    payment: order.payment,
    totals: order.totals,
    fulfillment: order.fulfillment,
    // The order's own link opens the order and pays for it, so it is kept
    // only while a card payment is still owed, and for this tab only. It is
    // the same link the backend emails to the guest.
    ...(order.payment === "AWAITING_CARD_PAYMENT"
      ? { guestToken: order.guestToken }
      : {}),
    quotedTotal,
    surchargeNote,
  };
  write(placedKey, placed);
  return placed;
}

export const placedOrder = () => read<PlacedOrder>(placedKey);
/** The payment arrived: the order's link is no longer needed here. */
export function dropPlacedOrderLink() {
  const placed = placedOrder();
  if (!placed) return;
  const { guestToken: _dropped, ...rest } = placed;
  write(placedKey, { ...rest, payment: "PAID" });
}
export const forgetPlacedOrder = () => write(placedKey, undefined);

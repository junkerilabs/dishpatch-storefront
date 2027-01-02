"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { z } from "zod";

// The guest's order, kept on their device. It holds ids, choices, quantities
// and notes only: names and prices are always read again from the server,
// and nothing about the guest is kept with it. A restaurant's site has its
// own address, so the browser already keeps each restaurant's cart apart.

const lineSchema = z.object({
  key: z.string().min(1).max(64),
  itemId: z.string().min(1).max(64),
  choiceIds: z.array(z.string().min(1).max(64)).max(100),
  quantity: z.number().int().min(1).max(999),
  note: z.string().max(500).optional(),
});
const cartSchema = z.object({
  v: z.literal(1),
  savedAt: z.number(),
  lines: z.array(lineSchema).max(100),
});

export type CartLine = z.infer<typeof lineSchema>;
export type SavedCart = z.infer<typeof cartSchema>;
export type NewLine = Omit<CartLine, "key">;

/** A cart left longer than this is said to be old when the guest returns. */
export const cartKeptForMs = 7 * 24 * 60 * 60 * 1000;

const empty: SavedCart = { v: 1, savedAt: 0, lines: [] };
const changed = "dishpatch-cart-changed";
export const cartKey = (locationId: string) => `dishpatch.cart.${locationId}`;

/** Reads a saved cart. Anything that is not a cart reads as an empty one. */
export function readCart(text: string | null): SavedCart {
  if (!text) return empty;
  try {
    const cart = cartSchema.safeParse(JSON.parse(text));
    return cart.success ? cart.data : empty;
  } catch {
    return empty;
  }
}

const sameLine = (a: NewLine, b: NewLine) =>
  a.itemId === b.itemId &&
  (a.note ?? "") === (b.note ?? "") &&
  a.choiceIds.length === b.choiceIds.length &&
  [...a.choiceIds].sort().join() === [...b.choiceIds].sort().join();

/**
 * Adds a line, or raises the quantity of the same dish with the same choices,
 * up to the most that one line of it may have.
 */
export function withLine(
  lines: CartLine[],
  line: NewLine,
  most = 999,
): CartLine[] {
  const twin = lines.find((other) => sameLine(other, line));
  if (twin)
    return lines.map((other) =>
      other === twin
        ? {
            ...other,
            quantity: Math.min(most, other.quantity + line.quantity),
          }
        : other,
    );
  return [...lines, { ...line, key: crypto.randomUUID() }];
}

/** Replaces the line with this key, keeping its place. */
export function withChangedLine(
  lines: CartLine[],
  key: string,
  line: NewLine,
): CartLine[] {
  return lines.map((other) => (other.key === key ? { ...line, key } : other));
}

export const cartCount = (cart: SavedCart) =>
  cart.lines.reduce((count, line) => count + line.quantity, 0);

// One parsed cart per stored text, so React sees the same object until the
// text changes.
let lastText: string | null = null;
let lastCart: SavedCart = empty;
function snapshot(key: string | undefined): SavedCart {
  if (!key) return empty;
  let text: string | null = null;
  try {
    text = localStorage.getItem(key);
  } catch {
    // Storage is switched off: the cart lasts as long as the page.
    return memory.get(key) ?? empty;
  }
  if (text !== lastText || lastKey !== key) {
    lastText = text;
    lastKey = key;
    lastCart = readCart(text);
  }
  return lastCart;
}
let lastKey: string | undefined;
const memory = new Map<string, SavedCart>();

function save(key: string, lines: CartLine[]) {
  const cart: SavedCart = { v: 1, savedAt: Date.now(), lines };
  try {
    if (lines.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(cart));
  } catch {
    memory.set(key, cart);
  }
  window.dispatchEvent(new Event(changed));
}

function subscribe(onChange: () => void) {
  // "storage" is another tab changing the cart. The other is this tab.
  window.addEventListener("storage", onChange);
  window.addEventListener(changed, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(changed, onChange);
  };
}

/** The cart for one location, and the ways to change it. */
export function useCart(locationId: string | undefined) {
  const key = locationId ? cartKey(locationId) : undefined;
  const cart = useSyncExternalStore(
    subscribe,
    () => snapshot(key),
    () => empty,
  );
  const change = useCallback(
    (next: (lines: CartLine[]) => CartLine[]) => {
      if (key) save(key, next(snapshot(key).lines));
    },
    [key],
  );
  return useMemo(
    () => ({
      cart,
      count: cartCount(cart),
      add: (line: NewLine, most?: number) =>
        change((lines) => withLine(lines, line, most)),
      replace: (lineKey: string, line: NewLine) =>
        change((lines) => withChangedLine(lines, lineKey, line)),
      setQuantity: (lineKey: string, quantity: number) =>
        change((lines) =>
          lines.map((line) =>
            line.key === lineKey
              ? { ...line, quantity: Math.max(1, Math.min(999, quantity)) }
              : line,
          ),
        ),
      remove: (lineKey: string) =>
        change((lines) => lines.filter((line) => line.key !== lineKey)),
      /** Drops lines, such as dishes that are no longer on the menu. */
      keepOnly: (keys: string[]) =>
        change((lines) => lines.filter((line) => keys.includes(line.key))),
      clear: () => change(() => []),
    }),
    [cart, change],
  );
}

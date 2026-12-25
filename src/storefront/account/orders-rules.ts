import type { OrderItem, OrderSummaryResponse } from "@/api/generated/model";
import type { NewLine } from "@/storefront/ordering/cart-store";
import { firstMissing } from "@/storefront/ordering/option-rules";
import type { Dishes } from "@/storefront/site/dishes";

const finished = ["PICKED_UP", "DELIVERED", "CANCELLED"];
/** Still on its way: it links to its tracking page. */
export const inProgress = (order: OrderSummaryResponse) =>
  !finished.includes(order.status ?? "");

/** "1 × Jhol momo · 2 × Dal bhat": an order's dishes on one line. */
export const linesInWords = (lines: OrderItem[] | undefined) =>
  (lines ?? [])
    .map((line) => `${line.quantity ?? 1} × ${line.itemName ?? "A dish"}`)
    .join(" · ");

/** "Tuesday, December 15", in the restaurant's time zone. */
export function dayInWords(at: string | undefined, timeZone?: string) {
  if (!at) return "";
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return "";
  const format = (zone?: string) =>
    new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      timeZone: zone,
    }).format(when);
  try {
    return format(timeZone);
  } catch {
    return format();
  }
}

export type LeftOut = {
  name: string;
  why: "gone" | "soldOut" | "choices";
};
export const leftOutWords: Record<LeftOut["why"], string> = {
  gone: "no longer on the menu",
  soldOut: "sold out today",
  choices: "its options have changed, so choose them again on the menu",
};

/**
 * What "Order again" puts in the cart: each line's dish, quantity and choices
 * as they are on today's menu. The cart reads names and prices from the menu,
 * so nothing of the old order's prices comes along. A dish that is gone or
 * sold out, or whose choices no longer fit, is left out and named.
 */
export function orderAgain(
  lines: OrderItem[] | undefined,
  dishes: Dishes,
): { add: NewLine[]; leftOut: LeftOut[] } {
  const add: NewLine[] = [];
  const leftOut: LeftOut[] = [];
  for (const line of lines ?? []) {
    const name = line.itemName ?? "A dish";
    const dish = line.itemId ? dishes.get(line.itemId) : undefined;
    if (!dish) {
      leftOut.push({ name, why: "gone" });
      continue;
    }
    if (dish.soldOut) {
      leftOut.push({ name: dish.name, why: "soldOut" });
      continue;
    }
    const wanted = (line.modifiers ?? []).map((choice) => choice.choiceId);
    const open = new Set(
      dish.groups.flatMap((group) =>
        group.choices
          .filter((choice) => !choice.soldOut)
          .map((choice) => choice.id),
      ),
    );
    const choiceIds = wanted.filter(
      (id): id is string => id !== undefined && open.has(id),
    );
    const tooMany = dish.groups.some(
      (group) =>
        group.choices.filter((choice) => choiceIds.includes(choice.id)).length >
        group.max,
    );
    if (
      choiceIds.length !== wanted.length ||
      tooMany ||
      firstMissing(dish, choiceIds)
    ) {
      leftOut.push({ name: dish.name, why: "choices" });
      continue;
    }
    add.push({
      itemId: dish.id,
      choiceIds,
      // Within what the dish allows today.
      quantity: Math.max(
        dish.minQuantity,
        Math.min(dish.maxQuantity, line.quantity ?? 1),
      ),
      note: line.specialInstructions?.slice(0, 500) || undefined,
    });
  }
  return { add, leftOut };
}

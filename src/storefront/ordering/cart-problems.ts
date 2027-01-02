import type { ApiProblem } from "@/api/http";
import type { Dish } from "@/storefront/site/dishes";
import type { CartLine } from "./cart-store";

/** What no longer fits, in words, and the cart lines a fix would act on. */
export type CartProblem = {
  message: string;
  /** Lines the guest can remove to fix it. */
  removeKeys?: string[];
  /** Lines the guest can open to choose again. */
  editKeys?: string[];
  /** The menu is the way out: add more, or come back later. */
  toMenu?: boolean;
  /** Nothing in the order is to blame, so changing it would not help. */
  notTheOrder?: boolean;
};

const text = (value: unknown) =>
  typeof value === "string" ? value : undefined;

/**
 * A refusal from the cart check as a message with a way to fix it. It goes
 * by the backend's code, never by its wording.
 */
export function cartProblem(
  problem: Pick<ApiProblem, "code" | "extra">,
  lines: CartLine[],
  dishes: ReadonlyMap<string, Dish>,
  minimum: (amount: string) => string,
): CartProblem {
  const itemId = text(problem.extra.itemId);
  const choiceId = text(problem.extra.choiceId);
  const ofItem = lines.filter((line) => line.itemId === itemId);
  const name = (itemId && dishes.get(itemId)?.name) || "A dish in your order";
  const keys = ofItem.map((line) => line.key);
  switch (problem.code) {
    case "ITEM_NOT_ON_MENU":
      return {
        message: `${name} is no longer on the menu.`,
        removeKeys: keys,
      };
    case "ITEM_SOLD_OUT":
      return { message: `${name} is sold out.`, removeKeys: keys };
    case "CHOICE_SOLD_OUT":
    case "CHOICE_NOT_OFFERED":
    case "CHOICE_REPEATED":
    case "CHOICE_COUNT_INVALID": {
      const affected = choiceId
        ? ofItem.filter((line) => line.choiceIds.includes(choiceId))
        : ofItem;
      return {
        message: `The options for ${name} have changed. Please choose again.`,
        editKeys: (affected.length ? affected : ofItem).map((line) => line.key),
        removeKeys: keys,
      };
    }
    case "LOCATION_CLOSED":
      return {
        message:
          "This location isn't taking orders right now. Your order is saved for later.",
      };
    case "BELOW_MINIMUM_ORDER": {
      const amount = text(problem.extra.minOrderAmount);
      return {
        message: amount
          ? `The minimum order is ${minimum(amount)}. Add more items to continue.`
          : "Your order is below the minimum. Add more items to continue.",
        toMenu: true,
      };
    }
    case "ABOVE_MAXIMUM_ORDER":
      return {
        message:
          "This order is too large to place online. Remove an item, or call the restaurant.",
      };
    case "OUTSIDE_DELIVERY_ZONES":
      return {
        message:
          "That address is outside the delivery area. Change the address, or switch to pickup.",
      };
    case "DELIVERY_PLACE_MISSING":
      return { message: "Enter your delivery address to see the total." };
    case "DELIVERY_ADDRESS_MISSING":
      return { message: "Enter a street address for delivery." };
    case "REQUESTED_TIME_TOO_SOON":
    case "REQUESTED_TIME_NOT_AVAILABLE":
    case "REQUESTED_TIME_TOO_FAR_AHEAD":
      return {
        message: "That time is no longer available. Choose another time.",
      };
    case "SCHEDULED_ORDERS_NOT_OFFERED":
      return {
        message:
          "This location isn't taking scheduled orders. Order ASAP instead.",
      };
    case "PAYMENT_METHOD_NOT_ACCEPTED":
      return {
        message:
          "That payment method isn't accepted for this order. Choose another.",
      };
    case "PICKUP_NOT_OFFERED":
      return { message: "This location doesn't offer pickup right now." };
    case "DELIVERY_NOT_OFFERED":
      return { message: "This location doesn't deliver right now." };
    case "ACCESS_DENIED":
      return {
        message:
          "Your sign-in couldn't be checked. Reload this page and try again, or call the restaurant.",
        notTheOrder: true,
      };
    default:
      // A code this page does not know says nothing about the dishes.
      return {
        message:
          "This order can't be placed right now. Try again in a moment, or call the restaurant.",
        notTheOrder: true,
      };
  }
}

export type Gone = { line: CartLine; why: "gone" | "soldOut" };

/** Lines whose dish is gone from the live menu, or sold out. */
export function goneLines(
  lines: CartLine[],
  dishes: ReadonlyMap<string, Dish>,
): Gone[] {
  const gone: Gone[] = [];
  for (const line of lines) {
    const dish = dishes.get(line.itemId);
    if (!dish) gone.push({ line, why: "gone" });
    else if (dish.soldOut) gone.push({ line, why: "soldOut" });
  }
  return gone;
}

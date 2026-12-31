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
          "We are closed right now, so this order cannot be placed yet. Your order is saved for when we open.",
      };
    case "BELOW_MINIMUM_ORDER": {
      const amount = text(problem.extra.minOrderAmount);
      return {
        message: amount
          ? `The smallest order we take is ${minimum(amount)}. Add a little more to go on.`
          : "This order is under the smallest order we take. Add a little more to go on.",
        toMenu: true,
      };
    }
    case "ABOVE_MAXIMUM_ORDER":
      return {
        message:
          "This order is larger than we can take online. Please remove something, or call us.",
      };
    case "OUTSIDE_DELIVERY_ZONES":
      return {
        message:
          "That address is outside the area we deliver to. You can change the address, or switch to pickup.",
      };
    case "DELIVERY_PLACE_MISSING":
      return { message: "Add your delivery address to see the full price." };
    case "DELIVERY_ADDRESS_MISSING":
      return { message: "Add the street address to deliver to." };
    case "REQUESTED_TIME_TOO_SOON":
    case "REQUESTED_TIME_NOT_AVAILABLE":
    case "REQUESTED_TIME_TOO_FAR_AHEAD":
      return {
        message:
          "That time is no longer open. Choose another time for your order.",
      };
    case "SCHEDULED_ORDERS_NOT_OFFERED":
      return {
        message:
          "This location is not taking orders for a later time. Order for as soon as possible instead.",
      };
    case "PAYMENT_METHOD_NOT_ACCEPTED":
      return {
        message:
          "That way to pay is not taken for this order. Choose another one.",
      };
    case "PICKUP_NOT_OFFERED":
      return { message: "This location does not offer pickup right now." };
    case "DELIVERY_NOT_OFFERED":
      return { message: "This location does not deliver right now." };
    case "ACCESS_DENIED":
      return {
        message:
          "We could not check your sign-in for this order. Please reload this page and try again, or call us.",
        notTheOrder: true,
      };
    default:
      // A code this page does not know says nothing about the dishes.
      return {
        message:
          "We could not take this order just now. Please try again in a moment, or call us.",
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

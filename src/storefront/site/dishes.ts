import { cache } from "react";
import { getLocationMenu } from "@/api/generated/endpoints/public-menu-controller/public-menu-controller";
import type { PublicMenu } from "@/api/generated/model";
import { formatMoney } from "@/lib/money";

/** A dish as a home page section shows it. */
export type Dish = {
  id: string;
  name: string;
  description?: string;
  /** HTTPS, or absent. */
  imageUrl?: string;
  /** Ready to show, such as "$12.50". Absent when the price is not known. */
  price?: string;
  soldOut: boolean;
  /** The guest has choices to make before it can go in the cart. */
  hasChoices: boolean;
};
export type Dishes = ReadonlyMap<string, Dish>;

/**
 * The dishes on a location's live menu, by id. An archived dish is not on
 * the menu, so it is not here either.
 */
export function readDishes(
  menu: PublicMenu | undefined,
  currency: string | undefined,
): Dishes {
  const dishes = new Map<string, Dish>();
  for (const category of menu?.categories ?? [])
    for (const item of category.items ?? []) {
      if (!item.id || !item.name) continue;
      const price = formatMoney({ amount: item.price, currency });
      dishes.set(item.id, {
        id: item.id,
        name: item.name,
        ...(item.description ? { description: item.description } : {}),
        ...(item.imageUrl && /^https:\/\/[^\s/?#]/.test(item.imageUrl)
          ? { imageUrl: item.imageUrl }
          : {}),
        ...(price ? { price } : {}),
        soldOut: item.available === false,
        hasChoices: (item.modifierGroupIds?.length ?? 0) > 0,
      });
    }
  return dishes;
}

/** One request for the menu, however many sections on the page ask. */
export const getDishes = cache(
  async (
    locationId: string | undefined,
    currency: string | undefined,
  ): Promise<Dishes> =>
    locationId
      ? readDishes((await getLocationMenu(locationId)).data, currency)
      : new Map(),
);

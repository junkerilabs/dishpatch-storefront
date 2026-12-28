import { cache } from "react";
import { getLocationMenu } from "@/api/generated/endpoints/public-menu-controller/public-menu-controller";
import type { PublicMenu } from "@/api/generated/model";
import { formatMoney } from "@/lib/money";
import { isPictureUrl } from "./config";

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
  /** The menu's labels for the dish, such as "Vegan". */
  tags: string[];
  /** The choices to make, in the menu's order. */
  groups: OptionGroup[];
  /** The fewest and most of this dish one order can hold. */
  minQuantity: number;
  maxQuantity: number;
};
export type OptionChoice = {
  id: string;
  name: string;
  /** What it adds or takes off, such as "+$1.50". Absent when it is free. */
  price?: string;
  soldOut: boolean;
};
export type OptionGroup = {
  id: string;
  name: string;
  /** The fewest and most choices the guest may pick. */
  min: number;
  max: number;
  choices: OptionChoice[];
};
export type DishCategory = {
  id: string;
  name: string;
  description?: string;
  dishes: Dish[];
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
  return new Map(
    readCategories(menu, currency).flatMap((category) =>
      category.dishes.map((dish) => [dish.id, dish]),
    ),
  );
}

/**
 * The live menu as the menu page shows it: its categories in order, each
 * with its dishes. A category with no dishes is left out.
 */
export function readCategories(
  menu: PublicMenu | undefined,
  currency: string | undefined,
): DishCategory[] {
  const seen = new Set<string>();
  const groups = new Map<string, OptionGroup>();
  for (const group of menu?.modifierGroups ?? []) {
    if (!group.id) continue;
    const choices = (group.choices ?? []).flatMap((choice): OptionChoice[] => {
      if (!choice.id || !choice.name) return [];
      // "0.00" is free. Anything else is shown with its sign.
      const free = /^-?0*(\.0*)?$/.test(choice.priceDelta ?? "");
      const amount = free
        ? ""
        : formatMoney({ amount: choice.priceDelta, currency });
      return [
        {
          id: choice.id,
          name: choice.name,
          ...(amount
            ? { price: amount.startsWith("-") ? amount : `+${amount}` }
            : {}),
          soldOut: choice.available === false,
        },
      ];
    });
    const most = group.maxChoices ?? choices.length;
    groups.set(group.id, {
      id: group.id,
      name: group.name ?? "Options",
      min: Math.max(0, group.minChoices ?? 0),
      max: Math.max(1, Math.min(most, choices.length)),
      choices,
    });
  }
  return (menu?.categories ?? []).flatMap((category, index) => {
    const dishes: Dish[] = [];
    for (const item of category.items ?? []) {
      if (!item.id || !item.name || seen.has(item.id)) continue;
      seen.add(item.id);
      const price = formatMoney({ amount: item.price, currency });
      dishes.push({
        id: item.id,
        name: item.name,
        ...(item.description ? { description: item.description } : {}),
        ...(item.imageUrl && isPictureUrl(item.imageUrl)
          ? { imageUrl: item.imageUrl }
          : {}),
        ...(price ? { price } : {}),
        soldOut: item.available === false,
        hasChoices: (item.modifierGroupIds?.length ?? 0) > 0,
        tags: (item.tags ?? []).filter(Boolean),
        groups: (item.modifierGroupIds ?? []).flatMap(
          (id) => groups.get(id) ?? [],
        ),
        minQuantity: Math.max(1, item.minQuantity ?? 1),
        maxQuantity: Math.max(1, item.maxQuantity ?? 99),
      });
    }
    if (dishes.length === 0) return [];
    return [
      {
        id: category.id ?? `category-${index}`,
        name: category.name ?? "Menu",
        ...(category.description ? { description: category.description } : {}),
        dishes,
      },
    ];
  });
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

export async function getCategories(
  locationId: string | undefined,
  currency: string | undefined,
): Promise<DishCategory[]> {
  return locationId
    ? readCategories((await getLocationMenu(locationId)).data, currency)
    : [];
}

import type { DishCategory } from "@/storefront/site/dishes";

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * The dishes whose name or labels hold every word the guest typed, kept in
 * their categories. Accents and capitals do not matter.
 */
export function searchMenu(
  categories: DishCategory[],
  query: string,
): DishCategory[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return categories;
  return categories.flatMap((category) => {
    const dishes = category.dishes.filter((dish) => {
      const text = plain([dish.name, ...dish.tags].join(" "));
      return words.every((word) => text.includes(word));
    });
    return dishes.length > 0 ? [{ ...category, dishes }] : [];
  });
}

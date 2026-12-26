import Link from "next/link";
import type { SiteSection } from "@/storefront/site/config";
import type { Dish } from "@/storefront/site/dishes";
import { dishHref } from "@/storefront/site/pages";

/** No more than one row of picks sits above the menu. */
const most = 4;

/** The owner's featured dishes that are on this menu, in the owner's order. */
export function picksOf(
  sections: SiteSection[],
  dishes: Dish[],
): { heading: string; dishes: Dish[] } | undefined {
  const section = sections.find((one) => one.type === "FEATURED_DISHES");
  if (!section) return undefined;
  const byId = new Map(dishes.map((dish) => [dish.id, dish]));
  const chosen: Dish[] = [];
  for (const item of section.items) {
    const dish = item.menuItemId ? byId.get(item.menuItemId) : undefined;
    if (dish && !chosen.includes(dish)) chosen.push(dish);
  }
  return chosen.length > 0
    ? {
        heading: section.heading ?? "From the menu",
        dishes: chosen.slice(0, most),
      }
    : undefined;
}

/**
 * A row of dishes above the menu: the ones the owner featured on the home
 * page, under the owner's own heading. The page does not know which dishes
 * sell most, so it does not say so.
 */
export function MenuPicks({
  heading,
  dishes,
}: {
  heading: string;
  dishes: Dish[];
}) {
  return (
    <section aria-labelledby="menu-picks" className="mt-9">
      <h2 id="menu-picks" className="sf-h m-0 text-[clamp(24px,2.6cqi,32px)]">
        {heading}
      </h2>
      <ul className="mt-4 mb-0 grid list-none grid-cols-2 gap-x-4 gap-y-6 p-0 @min-[900px]:grid-cols-4">
        {dishes.map((dish) => (
          <li key={dish.id}>
            {/* The button sits outside the photo's frame, which may be round. */}
            <div className="relative">
              <div className="sf-slot aspect-square w-full rounded-picture">
                {dish.imageUrl && (
                  // biome-ignore lint/performance/noImgElement: the photo's host is the backend's storage, which this app does not resize
                  <img
                    src={dish.imageUrl}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 size-full object-cover"
                  />
                )}
              </div>
              <span className="absolute right-1.5 bottom-1.5">
                {dish.soldOut ? (
                  <span className="inline-flex min-h-11 items-center whitespace-nowrap rounded-button border border-line bg-card px-3 font-semibold text-[14px] text-quiet">
                    Sold out
                  </span>
                ) : (
                  <Link
                    href={dishHref(dish.id)}
                    scroll={false}
                    aria-label={`${dish.name}: ${dish.hasChoices ? "choose options" : "add to your order"}`}
                    className="sf-plus inline-flex flex-none items-center justify-center no-underline"
                  >
                    +
                  </Link>
                )}
              </span>
            </div>
            {/* Not a heading: the menu below has each dish's own. */}
            <p className="mt-3 mb-0 font-bold text-[16px]">{dish.name}</p>
            {dish.price && (
              <p className="mt-0.5 mb-0 text-[15px] text-quiet">{dish.price}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

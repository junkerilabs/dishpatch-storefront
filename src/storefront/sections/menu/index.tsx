import type { ReactNode } from "react";
import { halfPage, Photo as Sized } from "@/storefront/photo";
import type { SiteSection } from "@/storefront/site/config";
import { type Dish, type Dishes, getDishes } from "@/storefront/site/dishes";
import { dishHref, offerHref, pages } from "@/storefront/site/pages";
import type { Theme } from "@/storefront/theme/schema";
import type { SectionProps, Site } from "../types";
import { StripMotion } from "./strip-motion";

// These sections show dishes and lead to the menu. They hold no prices of
// their own, no cart and no ordering rules: a price is the text the menu
// gave, and adding a dish is a link.

const menuOf = (site: Site) =>
  getDishes(site.location?.id, site.details?.currency);

/** A dish's photo, or the theme's empty picture colour when it has none. */
function Photo({
  src,
  sizes = "280px",
  className,
  children,
}: {
  src: string | undefined;
  /** How wide it is drawn. A dish card is never wider than 280 px. */
  sizes?: string;
  className: string;
  children?: ReactNode;
}) {
  return (
    <div className={`sf-slot ${className}`}>
      {src && (
        // The dish's name is beside every photo, so the photo adds no words.
        <Sized
          sizes={sizes}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
      )}
      {children}
    </div>
  );
}

/** The add button, or "Sold out" in its place. */
function Add({ dish }: { dish: Dish }) {
  if (dish.soldOut)
    return (
      <span className="inline-flex min-h-11 items-center whitespace-nowrap rounded-button border border-line bg-card px-3 font-semibold text-[14px] text-quiet">
        Sold out
      </span>
    );
  return (
    <a
      href={dishHref(dish.id)}
      aria-label={
        dish.hasChoices ? `Choose options for ${dish.name}` : `Add ${dish.name}`
      }
      className="sf-plus inline-flex flex-none items-center justify-center no-underline"
    >
      +
    </a>
  );
}

const price = "font-bold text-[18px] whitespace-nowrap";

function SquareDishes({ dishes }: { dishes: Dish[] }) {
  return (
    <ul className="sf-hs mt-7 mb-0 list-none">
      {dishes.map((dish) => (
        <li
          key={dish.id}
          className="flex-[0_0_clamp(210px,23cqi,280px)] snap-start"
        >
          <div className="relative">
            <Photo
              src={dish.imageUrl}
              className="aspect-square w-full rounded-picture"
            />
            <span className="absolute right-2.5 bottom-2.5">
              <Add dish={dish} />
            </span>
          </div>
          <h3 className="mt-3 mb-0 font-bold text-[17px]">{dish.name}</h3>
          {dish.price && <p className="mt-0.5 mb-0 text-quiet">{dish.price}</p>}
        </li>
      ))}
    </ul>
  );
}

function RoundDishes({ dishes }: { dishes: Dish[] }) {
  return (
    <ul className="mt-8 mb-0 grid list-none grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-4 gap-y-8 p-0">
      {dishes.map((dish) => (
        <li key={dish.id} className="flex flex-col items-center text-center">
          <Photo
            src={dish.imageUrl}
            className="aspect-square w-[min(220px,100%)] rounded-full"
          />
          <h3 className="sf-h mt-3.5 mb-0 text-[24px]">{dish.name}</h3>
          {dish.description && (
            <p className="mt-1 mb-0 text-[15px] text-quiet">
              {dish.description}
            </p>
          )}
          <div className="mt-2.5 flex items-center gap-3">
            {dish.price && <span className={price}>{dish.price}</span>}
            <Add dish={dish} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function TileDishes({ dishes }: { dishes: Dish[] }) {
  return (
    <ul className="mt-7 mb-0 grid list-none grid-cols-[repeat(auto-fit,minmax(152px,1fr))] gap-[clamp(10px,1.4cqi,18px)] p-0">
      {dishes.map((dish) => (
        <li
          key={dish.id}
          className="flex flex-col gap-1.5 rounded-panel border border-line bg-card p-[clamp(10px,1.1cqi,14px)]"
        >
          <Photo
            src={dish.imageUrl}
            className="aspect-[4/3] w-full rounded-picture"
          />
          <h3 className="mt-2.5 mb-0 font-bold text-[18px]">{dish.name}</h3>
          <p className="m-0 flex-1 text-[15px] text-quiet">
            {dish.description}
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className={price}>{dish.price}</span>
            <Add dish={dish} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ListDishes({ dishes }: { dishes: Dish[] }) {
  return (
    <ol className="mt-7 mb-0 list-none border-line border-t p-0">
      {dishes.map((dish, index) => (
        <li
          key={dish.id}
          className="flex items-center gap-[clamp(12px,2.4cqi,32px)] border-line border-b py-[18px]"
        >
          <span
            aria-hidden="true"
            className="sf-h w-[2em] text-[22px] text-brand phone:hidden"
          >
            {`${index + 1}`.padStart(2, "0")}
          </span>
          <Photo
            src={dish.imageUrl}
            className="aspect-square flex-[0_0_clamp(72px,9cqi,112px)] rounded-picture"
          />
          <div className="min-w-0 flex-1">
            <h3 className="sf-h m-0 text-[clamp(20px,2.4cqi,28px)]">
              {dish.name}
            </h3>
            {dish.description && (
              <p className="mt-1 mb-0 text-[15px] text-quiet">
                {dish.description}
              </p>
            )}
          </div>
          {dish.price && <span className={price}>{dish.price}</span>}
          <Add dish={dish} />
        </li>
      ))}
    </ol>
  );
}

const featuredLayouts = {
  square: SquareDishes,
  round: RoundDishes,
  tile: TileDishes,
  list: ListDishes,
};

/** The owner's picks that are on the live menu, in the owner's order. */
function picked(section: SiteSection, dishes: Dishes) {
  const seen = new Set<string>();
  return section.items.flatMap((item) => {
    const dish = item.menuItemId ? dishes.get(item.menuItemId) : undefined;
    if (!dish || seen.has(dish.id)) return [];
    seen.add(dish.id);
    return [{ item, dish }];
  });
}

export function FeaturedDishesView({
  section,
  theme,
  dishes,
}: {
  section: SiteSection;
  theme: Theme;
  dishes: Dishes;
}) {
  const chosen = picked(section, dishes).map(({ dish }) => dish);
  if (chosen.length === 0) return null;
  const Layout = featuredLayouts[theme.layout.featured];
  return (
    <section id="featured" className="sf-wrap sf-sec">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2.5">
        <h2 className="sf-h m-0">{section.heading ?? "From the menu"}</h2>
        <a
          className="sf-btn sf-btn-o min-h-11 px-[18px] text-[15px]"
          href={pages.menu}
        >
          View menu
        </a>
      </div>
      <Layout dishes={chosen} />
    </section>
  );
}

export function DishSpotlightsView({
  section,
  theme,
  dishes,
  ordersOff,
}: {
  section: SiteSection;
  theme: Theme;
  dishes: Dishes;
  ordersOff?: boolean;
}) {
  const chosen = picked(section, dishes);
  if (chosen.length === 0) return null;
  const bleed = theme.layout.spotlight === "bleed";
  return (
    <section
      aria-label={section.heading ?? "House favourites"}
      className={bleed ? "my-[clamp(32px,4.6cqi,64px)]" : "sf-sec"}
    >
      <div
        // On a phone the spotlights are a row of cards to swipe.
        className={`flex flex-col phone:flex-row phone:gap-3.5 phone:overflow-x-auto phone:snap-x phone:snap-mandatory phone:px-5 phone:[scrollbar-width:none] ${bleed ? "" : "sf-wrap gap-[clamp(40px,5.6cqi,80px)]"}`}
      >
        {chosen.map(({ item, dish }, index) => (
          <article
            key={dish.id}
            className={`flex phone:flex-[0_0_84%] phone:snap-center phone:flex-col phone:items-stretch phone:gap-0 phone:overflow-hidden phone:rounded-panel phone:border phone:border-line phone:bg-card ${
              bleed
                ? `items-stretch ${index % 2 ? "bg-card" : "bg-band"}`
                : "items-center gap-[clamp(28px,5cqi,72px)]"
            } ${index % 2 ? "flex-row-reverse" : ""}`}
          >
            <Photo
              src={item.imageUrl ?? dish.imageUrl}
              sizes={halfPage}
              className={`flex-[1_1_50%] phone:aspect-[4/3] phone:min-h-0 phone:w-full phone:flex-none phone:rounded-none ${
                bleed
                  ? "min-h-[clamp(320px,34cqi,440px)]"
                  : "aspect-[5/4] rounded-spotlight"
              }`}
            />
            <div
              className={`flex min-w-0 flex-[1_1_50%] flex-col items-start justify-center gap-3.5 phone:flex-auto phone:p-5 ${
                bleed
                  ? "px-[clamp(20px,4.4cqi,56px)] py-[clamp(32px,5cqi,72px)]"
                  : ""
              }`}
            >
              <h2 className="sf-h m-0 text-[clamp(26px,3.6cqi,48px)]">
                {item.title ?? dish.name}
              </h2>
              {(item.text ?? dish.description) && (
                <p className="m-0 max-w-[28em] text-quiet">
                  {item.text ?? dish.description}
                </p>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-[18px] gap-y-2.5">
                {dish.soldOut ? (
                  <Add dish={dish} />
                ) : ordersOff ? (
                  <a className="sf-btn sf-btn-p" href={pages.menu}>
                    View the menu
                  </a>
                ) : (
                  <a className="sf-btn sf-btn-p" href={dishHref(dish.id)}>
                    Order now
                    <span className="sr-only">: {dish.name}</span>
                  </a>
                )}
                {dish.price && <span className={price}>{dish.price}</span>}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/** The offer of the week. Its button carries the code on to the menu. */
export function OfferSection({ section, site }: SectionProps) {
  const { heading, text, couponCode, imageUrl } = section;
  if (!heading && !couponCode) return null;
  return (
    <section className="sf-wrap sf-sec">
      <div className="flex flex-wrap sf-art-offer overflow-hidden rounded-panel bg-brand text-on-brand">
        <div className="flex min-w-0 flex-[1_1_340px] flex-col items-start gap-3.5 p-[clamp(28px,4.4cqi,56px)]">
          {heading && <h2 className="sf-h m-0">{heading}</h2>}
          {text && <p className="m-0 max-w-[28em]">{text}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            {couponCode && (
              <p className="m-0 inline-flex min-h-[52px] items-center rounded-button border-2 border-current border-dashed px-[18px] font-extrabold tracking-[0.08em]">
                <span className="sr-only">Use the code </span>
                <span>{couponCode}</span>
              </p>
            )}
            <a
              className="sf-btn bg-on-brand text-brand"
              href={site.ordersOff ? pages.menu : offerHref(couponCode)}
            >
              {site.ordersOff
                ? "View the menu"
                : couponCode
                  ? "Add to my order"
                  : "Order now"}
            </a>
          </div>
        </div>
        {imageUrl && (
          <Photo
            src={imageUrl}
            sizes={halfPage}
            className="min-h-[280px] flex-[1_1_340px] bg-black/15"
          />
        )}
      </div>
    </section>
  );
}

/**
 * A strip of short phrases that moves sideways. A screen reader reads the
 * phrases once, as one sentence each, and never the moving copies.
 */
export function MovingStripSection({ section, site }: SectionProps) {
  const phrases = section.items.flatMap(
    (item) => item.title ?? item.text ?? [],
  );
  if (phrases.length === 0) return null;
  const run = `${phrases.join(" ✦ ")} ✦ `;
  // Enough copies to fill a wide page however short the phrases are.
  const copies = Math.max(2, Math.ceil(160 / run.length));
  const half = (
    <span className="flex-none whitespace-pre">{run.repeat(copies)}</span>
  );
  return (
    <section
      aria-label={section.heading ?? "In short"}
      className={site.theme.layout.tiltStrip ? "overflow-x-clip py-2" : ""}
    >
      <div className="sf-strip-top" aria-hidden="true" />
      <StripMotion
        className={site.theme.layout.tiltStrip ? "-mx-5 -rotate-[1.5deg]" : ""}
        wide={site.theme.layout.tiltStrip}
      >
        <div
          aria-hidden="true"
          className="sf-h overflow-hidden bg-second [padding:var(--sf-strip-pad)] text-[clamp(18px,2.2cqi,28px)] text-on-second"
        >
          <div className="sf-strip-track flex w-max">
            {half}
            {half}
          </div>
        </div>
      </StripMotion>
      <div className="sf-strip-bottom" aria-hidden="true" />
      <p className="sr-only">{phrases.join(". ")}.</p>
    </section>
  );
}

export async function FeaturedDishesSection({ section, site }: SectionProps) {
  if (section.items.length === 0) return null;
  return (
    <FeaturedDishesView
      section={section}
      theme={site.theme}
      dishes={await menuOf(site)}
    />
  );
}

export async function DishSpotlightsSection({ section, site }: SectionProps) {
  if (section.items.length === 0) return null;
  return (
    <DishSpotlightsView
      section={section}
      theme={site.theme}
      dishes={await menuOf(site)}
      ordersOff={site.ordersOff}
    />
  );
}

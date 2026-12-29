"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useId, useRef, useState } from "react";
import type { SiteMenu } from "@/api/generated/model";
import { Photo as Sized } from "@/storefront/photo";
import { Icon } from "@/storefront/sections/icons";
import type { Dish, DishCategory } from "@/storefront/site/dishes";
import { dishHref } from "@/storefront/site/pages";
import { searchMenu } from "./search";

const anchor = (category: DishCategory) => `menu-${category.id}`;

/** The button that opens a dish's sheet, or says the dish is sold out. */
function AddButton({ dish }: { dish: Dish }) {
  return dish.soldOut ? (
    // Still focusable, so a screen reader reaches it and hears why.
    <button
      type="button"
      aria-disabled="true"
      aria-label={`Sold out: ${dish.name}`}
      className="inline-flex min-h-11 cursor-not-allowed items-center whitespace-nowrap rounded-button border border-line bg-card px-3 font-semibold text-[14px] text-quiet"
    >
      Sold out
    </button>
  ) : (
    // A link, so the dish's sheet has its own address and Back closes it.
    <Link
      href={dishHref(dish.id)}
      scroll={false}
      data-dish={dish.id}
      aria-label={
        dish.hasChoices ? `Choose options for ${dish.name}` : `Add ${dish.name}`
      }
      className="sf-plus inline-flex flex-none items-center justify-center no-underline"
    >
      +
    </Link>
  );
}

function Tags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {tags.map((tag) => (
        <li
          key={tag}
          className="rounded-full bg-band px-2.5 py-0.5 font-semibold text-[13px]"
        >
          {tag}
        </li>
      ))}
    </ul>
  );
}

function Photo({
  dish,
  sizes,
  className,
}: {
  dish: Dish;
  /** How wide the photo is drawn. */
  sizes: string;
  className: string;
}) {
  return (
    <div className={`sf-slot ${className}`}>
      <Sized
        sizes={sizes}
        src={dish.imageUrl ?? ""}
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute inset-0 size-full object-cover"
      />
    </div>
  );
}

/** Cards with cart: name, description, labels and price, with a small photo. */
function DishCard({ dish }: { dish: Dish }) {
  const add = <AddButton dish={dish} />;
  return (
    <li className="flex min-h-[136px] gap-3.5 rounded-panel border border-line bg-card p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="m-0 font-bold text-[17px]">{dish.name}</h3>
        <p className="m-0 flex-1 text-[15px] text-quiet">{dish.description}</p>
        <Tags tags={dish.tags} />
        {dish.price && <p className="m-0 font-bold">{dish.price}</p>}
      </div>
      {dish.imageUrl ? (
        <div className="relative flex-[0_0_108px] self-center">
          <Photo
            dish={dish}
            sizes="108px"
            className="aspect-square w-[108px] rounded-picture"
          />
          <span className="absolute -right-2 -bottom-2">{add}</span>
        </div>
      ) : (
        <span className="self-end">{add}</span>
      )}
    </li>
  );
}

/**
 * Photo grid: a large photo with the dish under it. A dish with no photo
 * gets a tinted tile that says its name.
 */
function DishTile({ dish }: { dish: Dish }) {
  return (
    <li className="flex min-w-0 flex-col">
      <div className="relative">
        {dish.imageUrl ? (
          <Photo
            dish={dish}
            sizes="(min-width: 701px) 34vw, 50vw"
            className="aspect-[4/3] w-full rounded-picture"
          />
        ) : (
          <div
            aria-hidden="true"
            // In the middle, because some themes cut the tile to a circle or
            // an arch; the full name is under it.
            className="sf-h grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-picture bg-band px-[14%] text-center text-[clamp(17px,2.4cqi,24px)] leading-[1.1] [overflow-wrap:anywhere]"
          >
            <span className="line-clamp-3">{dish.name}</span>
          </div>
        )}
        <span className="absolute right-2 bottom-2">
          <AddButton dish={dish} />
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="m-0 min-w-0 font-bold text-[17px] [overflow-wrap:anywhere]">
          {dish.name}
        </h3>
        {dish.price && <p className="m-0 font-bold">{dish.price}</p>}
      </div>
      {dish.description && (
        <p className="mt-1 mb-0 text-[15px] text-quiet">{dish.description}</p>
      )}
      {dish.tags.length > 0 && (
        <div className="mt-2">
          <Tags tags={dish.tags} />
        </div>
      )}
    </li>
  );
}

/** List with side categories: one dish to a row, with a small photo. */
function DishRow({ dish }: { dish: Dish }) {
  return (
    <li className="flex items-center gap-4 border-line border-b py-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="m-0 font-bold text-[17px]">{dish.name}</h3>
        {dish.description && (
          <p className="m-0 text-[15px] text-quiet">{dish.description}</p>
        )}
        <Tags tags={dish.tags} />
        {dish.price && <p className="m-0 font-bold">{dish.price}</p>}
      </div>
      {dish.imageUrl && (
        <Photo
          dish={dish}
          sizes="88px"
          className="size-[88px] flex-none rounded-picture"
        />
      )}
      <AddButton dish={dish} />
    </li>
  );
}

/** Printed menu: the name, a dotted leader and the price, with no photo. */
function DishLine({ dish }: { dish: Dish }) {
  return (
    <li className="flex items-start gap-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline gap-2.5">
          <h3 className="m-0 min-w-0 font-bold text-[17px] [overflow-wrap:anywhere]">
            {dish.name}
          </h3>
          <span
            aria-hidden="true"
            className="min-w-6 flex-1 border-current border-b border-dotted opacity-40"
          />
          {dish.price && <p className="m-0 font-bold">{dish.price}</p>}
        </div>
        {dish.description && (
          <p className="m-0 text-[15px] text-quiet">{dish.description}</p>
        )}
        <Tags tags={dish.tags} />
      </div>
      <AddButton dish={dish} />
    </li>
  );
}

/** What differs between the layouts: the dish, and how a category lists them. */
const arrangements: Record<
  SiteMenu,
  { Dish: (props: { dish: Dish }) => React.ReactNode; list: string }
> = {
  CARDS_WITH_CART: {
    Dish: DishCard,
    list: "grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-3.5",
  },
  PHOTO_GRID: {
    Dish: DishTile,
    // Two across on a phone, three on a tablet, four where there is room.
    list: "grid grid-cols-2 gap-x-4 gap-y-7 desk:grid-cols-3 roomy:grid-cols-4",
  },
  SIDE_CATEGORIES: { Dish: DishRow, list: "border-line border-t" },
  PRINTED_MENU: { Dish: DishLine, list: "border-ink border-t-2" },
};

/**
 * The menu: the categories, which follow the scroll, a search, and the
 * dishes. It arrives drawn, so it reads without scripts. Every layout has the
 * same parts; only how they are arranged differs.
 */
export function MenuBrowser({
  categories,
  layout = "CARDS_WITH_CART",
}: {
  categories: DishCategory[];
  layout?: SiteMenu;
}) {
  const { Dish: DishItem, list: listClass } = arrangements[layout];
  // Where there is room, this layout's search and categories are a column
  // at the left. Below that they are the bar every layout has.
  const side = layout === "SIDE_CATEGORIES";
  const printed = layout === "PRINTED_MENU";
  const [query, setQuery] = useState("");
  // A menu of a few screens is laid out in no time as a whole. Leaving parts
  // of it out would only make it move as a guest scrolls or taps.
  const large = categories.reduce((n, one) => n + one.dishes.length, 0) >= 40;
  const [current, setCurrent] = useState(categories[0]?.id);
  const shown = searchMenu(categories, useDeferredValue(query));
  const searching = query.trim() !== "";
  const searchId = useId();
  const list = useRef<HTMLDivElement>(null);
  const count = shown.reduce(
    (sum, category) => sum + category.dishes.length,
    0,
  );

  // The category at the top of the screen is the current one.
  useEffect(() => {
    // While searching, the category bar is not shown.
    if (searching) return;
    const sections =
      list.current?.querySelectorAll<HTMLElement>("[data-category]");
    if (!sections?.length || typeof IntersectionObserver === "undefined")
      return;
    const watcher = new IntersectionObserver(
      (entries) => {
        const top = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) => a.boundingClientRect.top - b.boundingClientRect.top,
          )[0];
        const id = (top?.target as HTMLElement | undefined)?.dataset.category;
        if (id) setCurrent(id);
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    for (const section of sections) watcher.observe(section);
    return () => watcher.disconnect();
  }, [searching]);

  return (
    <div className={side ? "roomy:flex roomy:items-start roomy:gap-8" : ""}>
      <div
        className={`sticky top-0 z-10 mt-8 flex items-center gap-2 border-line border-y bg-page py-3 ${
          side
            ? "roomy:top-4 roomy:max-h-[calc(100dvh-2rem)] roomy:flex-[0_0_210px] roomy:flex-col roomy:items-stretch roomy:gap-3 roomy:overflow-y-auto roomy:border-0 roomy:py-0"
            : ""
        }`}
      >
        <label
          htmlFor={searchId}
          className={`flex min-h-11 flex-[0_1_220px] items-center gap-2 rounded-full border border-line bg-card px-3.5 phone:flex-[1_0_150px] @max-[359px]:min-w-0 @max-[359px]:flex-[1_1_0]! ${
            side ? "roomy:flex-none roomy:rounded-button" : ""
          }`}
        >
          <span aria-hidden="true" className="text-quiet">
            <Icon name="search" size={18} />
          </span>
          <span className="sr-only">Search the menu</span>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search the menu"
            maxLength={100}
            autoComplete="off"
            className="min-w-0 flex-1 border-0 bg-transparent text-[16px] text-ink outline-none placeholder:text-quiet"
          />
        </label>
        {!searching && (
          <nav
            aria-label="Menu categories"
            className={`flex min-w-0 flex-1 scroll-px-10 gap-2 overflow-x-auto [scrollbar-width:none] ${
              side ? "roomy:flex-none roomy:flex-col roomy:gap-0" : ""
            }`}
          >
            {categories.map((category) => (
              <a
                key={category.id}
                href={`#${anchor(category)}`}
                aria-current={category.id === current ? "true" : undefined}
                onClick={() => setCurrent(category.id)}
                className={
                  printed
                    ? // Text links, as on a paper menu's index.
                      "inline-flex min-h-11 flex-none items-center whitespace-nowrap border-transparent border-b-2 px-2.5 font-semibold no-underline aria-[current]:border-ink"
                    : `inline-flex min-h-11 flex-none items-center whitespace-nowrap rounded-full border border-line px-[18px] font-semibold no-underline aria-[current]:border-ink aria-[current]:bg-ink aria-[current]:text-page ${
                        side
                          ? "roomy:justify-between roomy:gap-3 roomy:whitespace-normal roomy:rounded-none roomy:border-0 roomy:border-transparent roomy:border-l-[3px] roomy:px-3 roomy:aria-[current]:border-brand roomy:aria-[current]:bg-transparent roomy:aria-[current]:font-bold roomy:aria-[current]:text-ink"
                          : ""
                      }`
                }
              >
                {category.name}
                {side && (
                  // How many dishes, where the list is a column.
                  <span
                    aria-hidden="true"
                    className="tight:hidden font-normal text-[14px] text-quiet"
                  >
                    {category.dishes.length}
                  </span>
                )}
              </a>
            ))}
          </nav>
        )}
      </div>

      <div className={side ? "roomy:min-w-0 roomy:flex-1" : ""}>
        <p className="sr-only" role="status">
          {searching
            ? count === 0
              ? "No dishes match."
              : `${count} ${count === 1 ? "dish matches" : "dishes match"}.`
            : ""}
        </p>

        <div
          ref={list}
          // Going back up by keyboard, a dish stops below the bar above it.
          className={`[&_a]:scroll-mt-20 [&_button]:scroll-mt-20 ${
            printed ? "roomy:columns-2 roomy:gap-x-[clamp(40px,6cqi,76px)]" : ""
          }`}
        >
          {shown.map((category) => (
            <section
              key={category.id}
              id={anchor(category)}
              data-category={category.id}
              aria-labelledby={`${anchor(category)}-name`}
              className={
                printed
                  ? // Columns cannot be balanced around sections not laid out.
                    "break-inside-avoid scroll-mt-24 pt-7"
                  : large
                    ? // Off-screen categories are not laid out until near. Their
                      // guessed height then changes, so only where the browser
                      // can hold the page still meanwhile.
                      "mt-7 scroll-mt-24 supports-[overflow-anchor:auto]:[contain-intrinsic-size:auto_600px] supports-[overflow-anchor:auto]:[content-visibility:auto]"
                    : "mt-7 scroll-mt-24"
              }
            >
              <h2
                id={`${anchor(category)}-name`}
                className="sf-h m-0 text-[clamp(24px,2.8cqi,34px)]"
              >
                {category.name}
              </h2>
              {category.description && (
                <p className="mt-1.5 mb-0 text-quiet">{category.description}</p>
              )}
              <ul className={`mt-4 mb-0 list-none p-0 ${listClass}`}>
                {category.dishes.map((dish) => (
                  <DishItem key={dish.id} dish={dish} />
                ))}
              </ul>
            </section>
          ))}
        </div>

        {searching && count === 0 && (
          <div className="mt-10 grid justify-items-start gap-3">
            <p className="m-0 font-bold text-[19px]">
              Nothing on the menu matches “{query.trim()}”.
            </p>
            <p className="m-0 text-quiet">
              Try a dish's name, or a label such as “vegan”.
            </p>
            <button
              type="button"
              className="sf-btn sf-btn-o"
              onClick={() => setQuery("")}
            >
              Show the whole menu
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

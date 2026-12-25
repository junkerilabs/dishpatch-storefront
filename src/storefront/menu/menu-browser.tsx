"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/storefront/sections/icons";
import type { Dish, DishCategory } from "@/storefront/site/dishes";
import { dishHref } from "@/storefront/site/pages";
import { searchMenu } from "./search";

const anchor = (category: DishCategory) => `menu-${category.id}`;

/** One dish: name, description, labels and price, with its add button. */
function DishCard({ dish }: { dish: Dish }) {
  const add = dish.soldOut ? (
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
  return (
    <li className="flex min-h-[136px] gap-3.5 rounded-panel border border-line bg-card p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="m-0 font-bold text-[17px]">{dish.name}</h3>
        <p className="m-0 flex-1 text-[15px] text-quiet">{dish.description}</p>
        {dish.tags.length > 0 && (
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {dish.tags.map((tag) => (
              <li
                key={tag}
                className="rounded-full bg-band px-2.5 py-0.5 font-semibold text-[13px]"
              >
                {tag}
              </li>
            ))}
          </ul>
        )}
        {dish.price && <p className="m-0 font-bold">{dish.price}</p>}
      </div>
      {dish.imageUrl ? (
        <div className="relative flex-[0_0_108px] self-center">
          <div className="sf-slot aspect-square w-[108px] rounded-picture">
            {/* biome-ignore lint/performance/noImgElement: the photo's host is the backend's storage, which this app does not resize */}
            <img
              src={dish.imageUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute inset-0 size-full object-cover"
            />
          </div>
          <span className="absolute -right-2 -bottom-2">{add}</span>
        </div>
      ) : (
        <span className="self-end">{add}</span>
      )}
    </li>
  );
}

/**
 * The menu: a bar of categories that follows the scroll, a search, and the
 * dishes. It arrives drawn, so it reads without scripts.
 */
export function MenuBrowser({ categories }: { categories: DishCategory[] }) {
  const [query, setQuery] = useState("");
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
    <>
      <div className="sticky top-0 z-10 mt-8 flex items-center gap-2 border-line border-y bg-page py-3">
        <label
          htmlFor={searchId}
          className="flex min-h-11 flex-[0_1_220px] items-center gap-2 rounded-full border border-line bg-card px-3.5 phone:flex-[1_0_150px]"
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
            className="flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none]"
          >
            {categories.map((category) => (
              <a
                key={category.id}
                href={`#${anchor(category)}`}
                aria-current={category.id === current ? "true" : undefined}
                onClick={() => setCurrent(category.id)}
                className="inline-flex min-h-11 flex-none items-center whitespace-nowrap rounded-full border border-line px-[18px] font-semibold no-underline aria-[current]:border-ink aria-[current]:bg-ink aria-[current]:text-page"
              >
                {category.name}
              </a>
            ))}
          </nav>
        )}
      </div>

      <p className="sr-only" role="status">
        {searching
          ? count === 0
            ? "No dishes match."
            : `${count} ${count === 1 ? "dish matches" : "dishes match"}.`
          : ""}
      </p>

      <div ref={list}>
        {shown.map((category) => (
          <section
            key={category.id}
            id={anchor(category)}
            data-category={category.id}
            aria-labelledby={`${anchor(category)}-name`}
            // Off-screen categories are not laid out until they are near.
            className="mt-7 scroll-mt-24 [contain-intrinsic-size:auto_600px] [content-visibility:auto]"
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
            <ul className="mt-4 mb-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-3.5 p-0">
              {category.dishes.map((dish) => (
                <DishCard key={dish.id} dish={dish} />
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
    </>
  );
}

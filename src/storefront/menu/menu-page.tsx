import { Suspense } from "react";
import { DishSheetHost } from "@/storefront/ordering/dish-sheet";
import { NoOrders } from "@/storefront/ordering/no-orders";
import { OrderDetails } from "@/storefront/ordering/order-details";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import type { DishCategory } from "@/storefront/site/dishes";
import { addressLine, openLine } from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";
import { menuLayoutOf } from "@/storefront/theme/looks";
import { MenuBrowser } from "./menu-browser";
import { MenuPicks, picksOf } from "./menu-picks";
import { MenuPlan } from "./menu-plan";
import { MenuPromo } from "./menu-promo";
import { OrderSummary, ViewOrderBar } from "./order-summary";

/**
 * The menu page: the location's own dishes and prices, in the page as it
 * arrives. A closed location's menu stays readable and says when it opens.
 */
export function MenuPage({
  site,
  categories,
}: {
  site: Site;
  categories: DishCategory[];
}) {
  const { location } = site;
  const open = openLine(location, site.now);
  const address = addressLine(location);
  const dishes = categories.flatMap((category) => category.dishes);
  const place = [location?.name, address].filter(Boolean).join(" · ");
  const picks = picksOf(site.config.content.sections, dishes);
  const layout = menuLayoutOf(site.config.look);
  // The order has a column beside the menu in two layouts. In the other two
  // it is the bar at the foot of the page, at every width.
  const column = layout === "CARDS_WITH_CART" || layout === "SIDE_CATEGORIES";
  return (
    <SiteShell site={site}>
      <div
        data-menu-layout={layout}
        className="sf-wrap flex items-start gap-[clamp(24px,3cqi,40px)] pt-7 pb-16"
      >
        <div className="min-w-0 flex-1">
          <h1 className="sf-h m-0 text-(length:--sf-h2)">{site.name} menu</h1>
          {(place || open) && (
            <p className="mt-2.5 mb-0 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-quiet">
              {place && <span>{place}</span>}
              {pages.locate && site.locations.length > 1 && (
                <a href={pages.locate} className="font-bold text-ink">
                  Change location
                </a>
              )}
              {open && (
                // On a phone the hours have a line of their own. Beside the
                // address they fit in one font and not in another, and the
                // page moved when the theme's font arrived.
                <span
                  className={`text-ink max-sm:basis-full ${open.open ? "sf-open" : "sf-open sf-closed"}`}
                >
                  {open.text}
                </span>
              )}
            </p>
          )}
          {open && !open.open && !site.ordersOff && (
            <p className="mt-4 mb-0 rounded-panel bg-band px-4 py-3 font-semibold">
              {location?.paused
                ? "We're not taking online orders right now."
                : "We're closed right now."}{" "}
              You can still browse the menu.
            </p>
          )}
          <NoOrders location={site.details} className="mt-4" />
          {categories.length > 0 && (
            <>
              {/* Nothing to plan where no order can be placed. */}
              {!site.ordersOff && (
                <Suspense fallback={null}>
                  <MenuPlan location={site.details} />
                  <OrderDetails
                    location={site.details}
                    restaurant={site.name}
                    manyLocations={site.locations.length > 1}
                    mapsKey={site.restaurant.publicKeys?.mapsBrowserKey}
                  />
                  {site.details && <MenuPromo location={site.details} />}
                </Suspense>
              )}
              {picks && <MenuPicks {...picks} />}
            </>
          )}
          {categories.length === 0 ? (
            <p className="mt-10 mb-0 text-quiet">
              The menu isn't available yet. Please check back soon.
            </p>
          ) : (
            <MenuBrowser categories={categories} layout={layout} />
          )}
        </div>
        {column && (
          <OrderSummary
            dishes={dishes}
            locationId={location?.id}
            currency={site.details?.currency}
            location={site.details}
          />
        )}
        <Suspense fallback={null}>
          <DishSheetHost
            dishes={dishes}
            locationId={location?.id}
            location={site.details}
          />
        </Suspense>
      </div>
      <ViewOrderBar always={!column} />
    </SiteShell>
  );
}

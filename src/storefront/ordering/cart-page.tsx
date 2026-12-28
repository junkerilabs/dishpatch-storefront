import Link from "next/link";
import { Suspense } from "react";
import { picksOf } from "@/storefront/menu/menu-picks";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import type { Dish } from "@/storefront/site/dishes";
import { pages } from "@/storefront/site/pages";
import { CartView } from "./cart-view";
import { DishSheetHost } from "./dish-sheet";

/**
 * "Your order" as a page of its own, which the header's cart and the menu's
 * "View order" bar open. A dish is changed, and one of the owner's picks
 * added, in the dish sheet without leaving the page.
 */
export function CartPage({ site, dishes }: { site: Site; dishes: Dish[] }) {
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-[clamp(20px,3cqi,40px)] pb-[clamp(40px,6cqi,80px)]">
        <Link
          href={pages.menu}
          className="inline-flex min-h-11 items-center font-semibold text-[15px] text-ink underline underline-offset-2"
        >
          ← Back to the menu
        </Link>
        <h1 className="sf-h m-0 mt-2 text-(length:--sf-h2)">Your order</h1>
        <Suspense fallback={null}>
          <CartView
            dishes={dishes}
            locationId={site.location?.id}
            currency={site.details?.currency}
            location={site.details}
            restaurant={site.name}
            manyLocations={site.locations.length > 1}
            picks={picksOf(site.config.content.sections, dishes)}
            mapsKey={site.restaurant.publicKeys?.mapsBrowserKey}
          />
          <DishSheetHost
            dishes={dishes}
            locationId={site.location?.id}
            location={site.details}
          />
        </Suspense>
      </div>
    </SiteShell>
  );
}

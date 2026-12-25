import { Suspense } from "react";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import type { Dish } from "@/storefront/site/dishes";
import { CartView } from "./cart-view";

/** "Your order" as a page of its own, which a phone's "View order" opens. */
export function CartPage({ site, dishes }: { site: Site; dishes: Dish[] }) {
  return (
    <SiteShell site={site}>
      <div className="sf-wrap mx-auto max-w-[640px] pt-7 pb-16">
        <h1 className="sf-h m-0 text-(length:--sf-h2)">Your order</h1>
        {site.location?.name && (
          <p className="mt-1.5 mb-5 text-quiet">
            Pickup from {site.location.name}
          </p>
        )}
        <Suspense fallback={null}>
          <CartView
            dishes={dishes}
            locationId={site.location?.id}
            currency={site.details?.currency}
          />
        </Suspense>
      </div>
    </SiteShell>
  );
}

import { Suspense } from "react";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { botCheckKey } from "@/storefront/site/bot-check";
import { mapHref, openLine } from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";
import { TrackOrder } from "./track-order";

export function TrackPage({ site }: { site: Site }) {
  const open = openLine(site.location, site.now);
  return (
    <SiteShell site={site} footer="order">
      <div className="sf-wrap pt-[clamp(24px,3.6cqi,48px)] pb-[clamp(40px,6cqi,80px)]">
        <Suspense fallback={null}>
          <TrackOrder
            location={site.details}
            restaurant={site.name}
            turnstileSiteKey={botCheckKey(site.restaurant)}
            mapHref={mapHref(site.location)}
            // "Open now · until 10 pm" under "Open today" is "until 10 pm".
            openText={
              open?.open ? open.text.replace(/^Open now · /, "") : undefined
            }
            registerHref={pages.register}
          />
        </Suspense>
      </div>
    </SiteShell>
  );
}

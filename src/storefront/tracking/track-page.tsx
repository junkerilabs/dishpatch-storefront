import { Suspense } from "react";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { botCheckKey } from "@/storefront/site/bot-check";
import { TrackOrder } from "./track-order";

export function TrackPage({ site }: { site: Site }) {
  return (
    <SiteShell site={site} footer="legal">
      <div className="sf-wrap pt-7 pb-16">
        <Suspense fallback={null}>
          <TrackOrder
            location={site.details}
            restaurant={site.name}
            turnstileSiteKey={botCheckKey(site.restaurant)}
          />
        </Suspense>
      </div>
    </SiteShell>
  );
}

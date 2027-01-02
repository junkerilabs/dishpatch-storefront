import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { StopOffers } from "./stop-offers";

export function StopOffersPage({ site }: { site: Site }) {
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-10 pb-20">
        <StopOffers restaurant={site.name} phone={site.details?.phone} />
      </div>
    </SiteShell>
  );
}

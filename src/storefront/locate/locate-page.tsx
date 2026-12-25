import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { LocationPicker } from "./location-picker";

export function LocatePage({ site }: { site: Site }) {
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-10 pb-16">
        <LocationPicker
          restaurant={site.name}
          locations={site.locations}
          currentId={site.location?.id}
          now={site.now.toISOString()}
        />
      </div>
    </SiteShell>
  );
}

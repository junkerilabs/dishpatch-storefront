import { Suspense } from "react";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { TrackOrder } from "./track-order";

export function TrackPage({ site }: { site: Site }) {
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-7 pb-16">
        <Suspense fallback={null}>
          <TrackOrder location={site.details} />
        </Suspense>
      </div>
    </SiteShell>
  );
}

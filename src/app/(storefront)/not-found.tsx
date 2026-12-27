import { Suspense } from "react";
import { SiteShell } from "@/storefront/sections/render";
import { getSite } from "@/storefront/site/get-site";
import { phoneLabel } from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";

/**
 * A page that finds, while it is drawn, that what was asked for is not
 * there. An address no page answers gets `[...missing]/route.ts` instead.
 */
export default function NotFound() {
  return (
    <Suspense fallback={null}>
      <Missing />
    </Suspense>
  );
}

async function Missing() {
  const site = await getSite();
  const phone = site.details?.phone ?? site.location?.phone;
  return (
    <SiteShell site={site}>
      <section className="sf-wrap grid justify-items-start gap-4 py-[clamp(48px,9cqi,120px)]">
        <h1 className="sf-h m-0 text-(length:--sf-h2)">
          We can’t find that page
        </h1>
        <p className="m-0 max-w-[34em] text-quiet">
          The address may be mistyped, or the page may have moved. The menu is a
          good place to start again.
        </p>
        <div className="mt-2 flex flex-wrap gap-3">
          <a className="sf-btn sf-btn-p" href={pages.menu}>
            Back to the menu
          </a>
          {phone && (
            <a className="sf-btn sf-btn-o" href={`tel:${phone}`}>
              Call {phoneLabel(phone)}
            </a>
          )}
        </div>
      </section>
    </SiteShell>
  );
}

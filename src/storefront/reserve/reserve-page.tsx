import { Suspense } from "react";
import type { ReservationOptionsResponse } from "@/api/generated/model";
import {
  Info,
  PageHead,
  pageCard,
  pageColumns,
  pageWrap,
} from "@/storefront/sections/page-head";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { botCheckKey } from "@/storefront/site/bot-check";
import {
  addressLine,
  countryOf,
  mapHref,
  phoneLabel,
} from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";
import { Booking } from "./booking";
import { ReserveForm } from "./reserve-form";

const card =
  "grid gap-3 rounded-panel border border-line bg-card p-[clamp(18px,3cqi,28px)]";
export const bookingPath = "/reservations";

export function ReservePage({
  site,
  options,
}: {
  site: Site;
  options: ReservationOptionsResponse;
}) {
  const { location, restaurant } = site;
  const address = addressLine(location);
  const map = mapHref(location);
  const largest = options.maxPartySize ?? 0;
  // The location's own photo, when the owner gave it one.
  const photo = /^https:\/\/[^\s/?#]/.test(location?.imageUrl ?? "")
    ? location?.imageUrl
    : undefined;
  return (
    <SiteShell site={site} orderBar>
      <div className={pageWrap}>
        <PageHead eyebrow="Reservations" title="Book a table">
          Choose a time and {site.name} will keep a table for you. There is no
          deposit.
        </PageHead>
        <div className={pageColumns}>
          <div className={`${pageCard} flex-[1.5_1_400px]`}>
            {location?.id && options.firstDate && options.lastDate ? (
              <ReserveForm
                locationId={location.id}
                locationName={location.name ?? site.name}
                phone={location.phone}
                phoneLabel={phoneLabel(location.phone)}
                countryCode={countryOf(site, location)}
                minPartySize={options.minPartySize ?? 1}
                maxPartySize={largest}
                firstDate={options.firstDate}
                lastDate={options.lastDate}
                timeZone={options.timeZone ?? location.timeZone}
                linkPath={bookingPath}
                turnstileSiteKey={botCheckKey(restaurant)}
              />
            ) : (
              <p className="m-0">There are no days to book right now.</p>
            )}
          </div>
          <aside
            aria-label="Good to know"
            className="grid min-w-0 flex-[1_1_320px] content-start gap-[22px]"
          >
            {photo && (
              <div className="sf-slot aspect-[4/3] w-full rounded-spotlight">
                {/* biome-ignore lint/performance/noImgElement: the photo's host is the backend's storage, which this app does not resize */}
                <img
                  src={photo}
                  alt=""
                  className="absolute inset-0 size-full object-cover"
                />
              </div>
            )}
            {location?.phone && (
              <Info icon="group" title={`${largest + 1} or more?`}>
                Call{" "}
                <a href={`tel:${location.phone}`} className="underline">
                  {phoneLabel(location.phone)}
                </a>
                . Large tables need a little planning.
              </Info>
            )}
            <Info icon="pin" title={location?.name ?? site.name}>
              {address}
              {address && map && " · "}
              {map && (
                <a
                  href={map}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  Get directions
                  <span className="sr-only"> (opens a map)</span>
                </a>
              )}
            </Info>
            <Info icon="bag" title="Rather eat at home?">
              <a href={pages.menu} className="underline">
                Order from the menu
              </a>{" "}
              instead.
            </Info>
          </aside>
        </div>
      </div>
    </SiteShell>
  );
}

/** The private page a booking's emailed link opens. */
export function BookingPage({ site }: { site: Site }) {
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-10 pb-16">
        <Suspense fallback={null}>
          <Booking />
        </Suspense>
      </div>
    </SiteShell>
  );
}

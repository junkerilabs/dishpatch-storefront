import { Suspense } from "react";
import type { ReservationOptionsResponse } from "@/api/generated/model";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import {
  addressLine,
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
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-7 pb-16">
        <p className="m-0 font-bold text-[13px] text-brand uppercase tracking-[0.14em]">
          Reservations
        </p>
        <h1 className="sf-h m-0 mt-1 text-(length:--sf-h2)">Book a table</h1>
        <p className="mt-2 mb-7 max-w-[60ch] text-quiet">
          Choose a time and {site.name} will keep a table for you. There is no
          deposit.
        </p>
        <div className="flex flex-wrap items-start gap-[clamp(20px,3cqi,36px)]">
          <div className={`${card} min-w-0 flex-[3_1_440px]`}>
            {location?.id && options.firstDate && options.lastDate ? (
              <ReserveForm
                locationId={location.id}
                locationName={location.name ?? site.name}
                phone={location.phone}
                phoneLabel={phoneLabel(location.phone)}
                minPartySize={options.minPartySize ?? 1}
                maxPartySize={largest}
                firstDate={options.firstDate}
                lastDate={options.lastDate}
                timeZone={options.timeZone ?? location.timeZone}
                linkPath={bookingPath}
                turnstileSiteKey={
                  restaurant.features?.botProtection
                    ? restaurant.publicKeys?.turnstile
                    : undefined
                }
              />
            ) : (
              <p className="m-0">There are no days to book right now.</p>
            )}
          </div>
          <aside className="grid min-w-0 flex-[2_1_280px] gap-4">
            {location?.phone && (
              <section className={card}>
                <h2 className="m-0 font-bold text-[18px]">
                  {largest + 1} or more?
                </h2>
                <p className="m-0">
                  Call{" "}
                  <a href={`tel:${location.phone}`} className="font-bold">
                    {phoneLabel(location.phone)}
                  </a>
                  . Large tables need a little planning.
                </p>
              </section>
            )}
            <section className={card}>
              <h2 className="m-0 font-bold text-[18px]">
                {location?.name ?? site.name}
              </h2>
              {address && <p className="m-0">{address}</p>}
              {map && (
                <a
                  href={map}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[44px] items-center justify-self-start font-bold"
                >
                  Get directions
                  <span className="sr-only"> (opens a map)</span>
                </a>
              )}
            </section>
            <section className={card}>
              <h2 className="m-0 font-bold text-[18px]">Rather eat at home?</h2>
              <p className="m-0">
                <a href={pages.menu} className="font-bold">
                  Order from the menu
                </a>{" "}
                instead.
              </p>
            </section>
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

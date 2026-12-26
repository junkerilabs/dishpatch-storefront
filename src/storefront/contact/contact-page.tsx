import type { Location } from "@/api/generated/model";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import {
  addressLine,
  countryOf,
  hoursLines,
  mapHref,
  openLine,
  phoneLabel,
} from "@/storefront/site/location-lines";
import { ContactForm } from "./contact-form";

const card =
  "grid gap-3 rounded-panel border border-line bg-card p-[clamp(18px,3cqi,28px)]";

/**
 * The contact page: a message form, and each location's phone, address with
 * directions, and hours.
 */
export function ContactPage({
  site,
  details,
}: {
  site: Site;
  /** Each location's hours, by id. A location without them shows none. */
  details: ReadonlyMap<string, Location>;
}) {
  const { restaurant } = site;
  const locations = site.locations.flatMap((location) =>
    location.id
      ? [
          {
            id: location.id,
            name: location.name ?? site.name,
            countryCode: countryOf(site, location),
          },
        ]
      : [],
  );
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-7 pb-16">
        <p className="m-0 font-bold text-[13px] text-brand uppercase tracking-[0.14em]">
          Contact
        </p>
        <h1 className="sf-h m-0 mt-1 text-(length:--sf-h2)">Get in touch</h1>
        <p className="mt-2 mb-7 max-w-[60ch] text-quiet">
          Questions or feedback? Send {site.name} a note and a person at the
          restaurant will reply by email.
        </p>
        <div className="flex flex-wrap items-start gap-[clamp(20px,3cqi,36px)]">
          <div className={`${card} min-w-0 flex-[3_1_420px]`}>
            {locations.length > 0 ? (
              <ContactForm
                restaurant={site.name}
                locations={locations}
                turnstileSiteKey={
                  restaurant.features?.botProtection
                    ? restaurant.publicKeys?.turnstile
                    : undefined
                }
              />
            ) : (
              <p className="m-0">
                Messages cannot be sent from this page right now.
              </p>
            )}
          </div>
          <div className="grid min-w-0 flex-[2_1_300px] gap-4">
            {site.locations.map((location) => {
              const address = addressLine(location);
              const map = mapHref(location);
              const open = openLine(location, site.now);
              const hours = hoursLines(
                details.get(location.id ?? "")?.weeklyHours,
              );
              return (
                <section
                  key={location.id}
                  aria-label={location.name ?? site.name}
                  data-location
                  className={card}
                >
                  <h2 className="m-0 font-bold text-[18px]">
                    {location.name ?? site.name}
                  </h2>
                  {open && <p className="m-0 font-semibold">{open.text}</p>}
                  {location.phone && (
                    <p className="m-0">
                      <a
                        href={`tel:${location.phone}`}
                        className="flex min-h-[44px] items-center font-bold text-[20px]"
                      >
                        <span className="sr-only">Call </span>
                        {phoneLabel(location.phone)}
                      </a>
                      <span className="text-[14px] text-quiet">
                        Fastest for anything about today’s order.
                      </span>
                    </p>
                  )}
                  {address && (
                    <p className="m-0 grid justify-items-start gap-1">
                      <span>{address}</span>
                      {map && (
                        <a
                          href={map}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-[44px] items-center font-bold"
                        >
                          Get directions
                          <span className="sr-only">
                            {" "}
                            to {location.name ?? site.name} (opens a map)
                          </span>
                        </a>
                      )}
                    </p>
                  )}
                  {hours.length > 0 && (
                    <div className="grid gap-1 border-line border-t pt-3">
                      <h3 className="m-0 font-bold text-[14px]">
                        Opening hours
                      </h3>
                      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-[15px]">
                        {hours.map((line) => (
                          <div key={line.days} className="contents">
                            <dt>{line.days}</dt>
                            <dd className="m-0 text-quiet">{line.hours}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </SiteShell>
  );
}

import type { Location } from "@/api/generated/model";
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
  hoursLines,
  mapHref,
  openLine,
  phoneLabel,
} from "@/storefront/site/location-lines";
import { ContactForm } from "./contact-form";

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
    <SiteShell site={site} orderBar>
      <div className={pageWrap}>
        <PageHead eyebrow="Contact" title="Get in touch">
          Questions or feedback? Send {site.name} a note and a person at the
          restaurant will reply by email.
        </PageHead>
        <div className={pageColumns}>
          <div className={`${pageCard} flex-[1.3_1_380px]`}>
            {locations.length > 0 ? (
              <ContactForm
                restaurant={site.name}
                locations={locations}
                turnstileSiteKey={botCheckKey(restaurant)}
              />
            ) : (
              <p className="m-0">
                Messages cannot be sent from this page right now.
              </p>
            )}
          </div>
          <aside
            aria-label="Other ways to reach us"
            className="grid min-w-0 flex-[1_1_320px] gap-8"
          >
            {site.locations.map((location) => {
              const name = location.name ?? site.name;
              const address = addressLine(location);
              const map = mapHref(location);
              const open = openLine(location, site.now);
              const hours = hoursLines(
                details.get(location.id ?? "")?.weeklyHours,
              );
              return (
                <section
                  key={location.id}
                  aria-label={name}
                  data-location
                  className="grid gap-[22px]"
                >
                  {/* One location needs no name above its rows. */}
                  {site.locations.length > 1 && (
                    <h2 className="sf-eb text-quiet">{name}</h2>
                  )}
                  {location.phone && (
                    <Info icon="tel" title="Call the restaurant">
                      <a href={`tel:${location.phone}`} className="underline">
                        <span className="sr-only">Call </span>
                        {phoneLabel(location.phone)}
                      </a>
                      <br />
                      Fastest for anything about today’s order.
                    </Info>
                  )}
                  {address && (
                    <Info icon="pin" title={name}>
                      {address}
                      {map && (
                        <>
                          <br />
                          <a
                            href={map}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline"
                          >
                            Get directions
                            <span className="sr-only">
                              {" "}
                              to {name} (opens a map)
                            </span>
                          </a>
                        </>
                      )}
                    </Info>
                  )}
                  {(hours.length > 0 || open) && (
                    <Info icon="clock" title="Opening hours">
                      {open && (
                        <span className="block font-semibold text-ink">
                          {open.text}
                        </span>
                      )}
                      {hours.length > 0 && (
                        <dl className="m-0">
                          {hours.map((line) => (
                            <div key={line.days}>
                              <dt className="inline">{line.days}: </dt>
                              <dd className="m-0 inline">{line.hours}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </Info>
                  )}
                </section>
              );
            })}
          </aside>
        </div>
      </div>
    </SiteShell>
  );
}

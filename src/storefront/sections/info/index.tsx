import { getLocation } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import type { Location, LocationSummary } from "@/api/generated/model";
import { halfPage, Photo } from "@/storefront/photo";
import {
  addressLine,
  hoursLines,
  mapHref,
  openLine,
  phoneLabel,
} from "@/storefront/site/location-lines";
import { pages, sectionAnchors } from "@/storefront/site/pages";
import { getReviews, type Review } from "@/storefront/site/reviews";
import { getRewardLines } from "@/storefront/site/rewards";
import { Icon } from "../icons";
import type { SectionProps, Site } from "../types";

const https = /^(?:https:\/\/[^\s/?#]|\/(?!\/))/;

function Picture({
  src,
  alt,
  sizes,
  className,
}: {
  src: string;
  alt: string;
  sizes: string;
  className: string;
}) {
  return (
    <div className={`sf-slot ${className}`}>
      <Photo
        sizes={sizes}
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="absolute inset-0 size-full object-cover"
      />
    </div>
  );
}

/** The restaurant's story, beside a photo when it has one. */
export function StorySection({ section, site }: SectionProps) {
  const { heading, text, imageUrl } = section;
  if (!heading && !text) return null;
  return (
    <section
      id={sectionAnchors.STORY}
      className="sf-art-band my-[clamp(32px,4.6cqi,64px)] bg-band"
    >
      <div
        className={`flex ${site.theme.layout.flipStory ? "flex-wrap-reverse" : "flex-wrap"}`}
      >
        {imageUrl && (
          <Picture
            src={imageUrl}
            alt=""
            sizes={halfPage}
            className="min-h-[clamp(220px,36cqi,460px)] flex-[1_1_380px]"
          />
        )}
        <div className="sf-wrap flex min-w-0 flex-[1_1_380px] flex-col items-start justify-center gap-4 py-[clamp(40px,6cqi,80px)]">
          <p className="sf-eb text-brand">Our story</p>
          {heading && <h2 className="sf-h m-0">{heading}</h2>}
          {text && (
            <p className="m-0 max-w-[30em] whitespace-pre-line text-quiet">
              {text}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/** The owner's photos, three across. */
export function GallerySection({ section, site }: SectionProps) {
  const photos = section.items.filter(
    (item) => item.imageUrl && https.test(item.imageUrl),
  );
  if (photos.length === 0) return null;
  return (
    <section className="sf-wrap sf-sec">
      <h2 className="sf-h m-0 text-center">
        {section.heading ?? "From the kitchen"}
      </h2>
      <ul className="mt-7 mb-0 grid list-none grid-cols-3 gap-[clamp(8px,1.6cqi,20px)] p-0">
        {photos.map((photo, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the owner may show one photo twice
          <li key={index}>
            <Picture
              src={photo.imageUrl ?? ""}
              alt={
                photo.title ??
                `Photo ${index + 1} of ${photos.length} from ${site.name}`
              }
              sizes="34vw"
              className="aspect-square w-full rounded-gallery"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Rewards, in the program's real figures. There is no app, so the boards'
 * app download part and phone picture are not here, and neither is their
 * sample points balance.
 */
export function RewardsView({
  section,
  site,
  lines,
}: SectionProps & { lines: string[] | undefined }) {
  if (!lines) return null;
  return (
    <section id={sectionAnchors.REWARDS} className="sf-wrap sf-sec">
      <div className="rounded-panel border border-line bg-card p-[clamp(28px,4.4cqi,56px)]">
        <p className="sf-eb text-brand">{site.name} rewards</p>
        <h2 className="sf-h mt-3 mb-0">
          {section.heading ?? "Every order earns points"}
        </h2>
        {section.text && (
          <p className="mt-3.5 mb-0 max-w-[30em] text-quiet">{section.text}</p>
        )}
        {lines.length > 0 && (
          <ul className="mt-5 mb-0 grid max-w-[34em] list-none gap-2.5 p-0">
            {lines.map((line) => (
              <li key={line} className="flex items-start gap-2.5 font-semibold">
                <span aria-hidden="true" className="mt-0.5 text-brand">
                  <Icon name="star" size={20} />
                </span>
                {line}
              </li>
            ))}
          </ul>
        )}
        {pages.signIn && (
          <a
            className="sf-btn sf-btn-p mt-6"
            href={
              pages.rewards
                ? `${pages.signIn}?next=${encodeURIComponent(pages.rewards)}`
                : pages.signIn
            }
          >
            Join rewards
          </a>
        )}
      </div>
    </section>
  );
}

export async function RewardsSection(props: SectionProps) {
  const { site } = props;
  return (
    <RewardsView
      {...props}
      lines={await getRewardLines(site.details?.currency, site.location?.id)}
    />
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span
      role="img"
      aria-label={`${rating} out of 5 stars`}
      className="text-brand tracking-[0.12em]"
    >
      {"★".repeat(rating)}
      <span className="opacity-30">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

/** Real reviews only, each saying where it was left. */
export function ReviewsView({
  section,
  reviews,
}: {
  section: SectionProps["section"];
  reviews: Review[];
}) {
  if (reviews.length === 0) return null;
  return (
    <section className="sf-sec sf-art-band my-[clamp(32px,4.6cqi,64px)] bg-band">
      <div className="sf-wrap">
        <h2 className="sf-h m-0">{section.heading ?? "What guests say"}</h2>
        <ul className="mt-7 mb-0 grid list-none grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-[18px] p-0">
          {reviews.map((review) => (
            <li key={review.id} className="flex">
              <figure className="m-0 flex flex-1 flex-col gap-3.5 rounded-panel bg-card p-[26px]">
                {review.rating && <Stars rating={review.rating} />}
                <blockquote className="m-0 flex-1">{review.body}</blockquote>
                <figcaption className="font-bold">
                  {review.name ?? "A guest"}
                  {(review.source || review.when) && (
                    <span className="font-normal text-quiet">
                      {" · "}
                      {[review.source && `on ${review.source}`, review.when]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  )}
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export async function ReviewsSection({ section, site }: SectionProps) {
  return (
    <ReviewsView
      section={section}
      reviews={await getReviews(site.location?.id, site.location?.timeZone)}
    />
  );
}

/** Short badges for the practical things guests check before they come. */
export function FeaturingSection({ section }: SectionProps) {
  const badges = section.items.flatMap((item) => item.title ?? []);
  if (badges.length === 0) return null;
  return (
    <section className="sf-wrap py-[clamp(20px,3cqi,40px)] text-center">
      <h2 className="sf-eb text-quiet">{section.heading ?? "Featuring"}</h2>
      <ul className="mt-4 mb-0 flex list-none flex-wrap justify-center gap-x-3 gap-y-2.5 p-0">
        {badges.map((badge) => (
          <li
            key={badge}
            className="inline-flex min-h-[52px] items-center gap-2.5 rounded-button border border-line bg-card py-1 pr-5 pl-2 font-semibold"
          >
            <span
              aria-hidden="true"
              className="flex size-9 flex-none items-center justify-center rounded-button bg-band"
            >
              <span className="size-2.5 rounded-full bg-brand" />
            </span>
            {badge}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The owner's questions and answers. The first is open. */
export function QuestionsSection({ section }: SectionProps) {
  const questions = section.items.filter((item) => item.title && item.text);
  if (questions.length === 0) return null;
  return (
    <section className="sf-wrap sf-sec">
      <h2 className="sf-h m-0">{section.heading ?? "Good to know"}</h2>
      <div className="mt-5 border-line border-t">
        {questions.map((question, index) => (
          <details
            key={question.title}
            open={index === 0}
            className="group border-line border-b"
          >
            <summary className="flex cursor-pointer list-none justify-between gap-4 py-[18px] font-bold text-[19px] [&::-webkit-details-marker]:hidden">
              {question.title}
              <span
                aria-hidden="true"
                className="self-start transition-transform group-open:rotate-45 motion-reduce:transition-none"
              >
                +
              </span>
            </summary>
            <p className="mt-0 mb-5 max-w-[44em] whitespace-pre-line text-quiet">
              {question.text}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

function LocationCard({
  location,
  details,
  site,
}: {
  location: LocationSummary;
  details: Location | undefined;
  site: Site;
}) {
  const open = openLine(location, site.now);
  const address = addressLine(location);
  const map = mapHref(location);
  const hours = hoursLines(details?.weeklyHours);
  const row = "m-0 flex items-start gap-2.5";
  return (
    <li className="grid content-start gap-3.5 rounded-panel border border-line bg-card p-[clamp(18px,2cqi,24px)]">
      <h3 className="sf-h m-0 text-[26px]">{location.name ?? site.name}</h3>
      {open && (
        <p className="m-0">
          <span className={open.open ? "sf-open" : "sf-open sf-closed"}>
            {open.text}
          </span>
        </p>
      )}
      {address && (
        <p className={row}>
          <span aria-hidden="true" className="mt-0.5 text-quiet">
            <Icon name="pin" size={18} />
          </span>
          {address}
        </p>
      )}
      {location.phone && (
        <p className={row}>
          <span aria-hidden="true" className="mt-0.5 text-quiet">
            <Icon name="tel" size={18} />
          </span>
          <a href={`tel:${location.phone}`}>{phoneLabel(location.phone)}</a>
        </p>
      )}
      {hours.length > 0 && (
        <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 border-line border-t pt-3.5 text-[15px]">
          {hours.map(({ days, hours: time }) => (
            <div key={days} className="contents">
              <dt className="text-quiet">{days}</dt>
              <dd className="m-0 text-right font-semibold">{time}</dd>
            </div>
          ))}
        </dl>
      )}
      {(location.id === site.location?.id || map) && (
        <div className="flex flex-wrap gap-2.5">
          {/* The menu orders from the visit's location until guests can pick one (DS-28). */}
          {location.id === site.location?.id && (
            <a
              className="sf-btn sf-btn-p min-h-12 flex-1 justify-center"
              href={pages.menu}
            >
              {site.ordersOff ? "View the menu" : "Order from here"}
            </a>
          )}
          {map && (
            <a
              className="sf-btn sf-btn-o min-h-12 flex-1 justify-center"
              href={map}
              rel="noopener noreferrer"
            >
              Get directions
              <span className="sr-only"> to {location.name ?? site.name}</span>
            </a>
          )}
        </div>
      )}
    </li>
  );
}

/** Each location with its address, phone, hours and whether it is open. */
export function LocationsView({
  section,
  site,
  details,
}: SectionProps & { details: ReadonlyMap<string, Location> }) {
  if (site.locations.length === 0) return null;
  return (
    <section id={sectionAnchors.LOCATIONS} className="sf-wrap sf-sec">
      <h2 className="sf-h m-0">
        {section.heading ??
          (site.locations.length === 1 ? "Find us" : "Our locations")}
      </h2>
      <ul className="mt-6 mb-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-[clamp(14px,2cqi,24px)] p-0">
        {site.locations.map((location) => (
          <LocationCard
            key={location.id}
            location={location}
            details={details.get(location.id ?? "")}
            site={site}
          />
        ))}
      </ul>
    </section>
  );
}

/** The most locations whose hours the page asks for. */
const mostHours = 8;

export async function LocationsSection(props: SectionProps) {
  const { site } = props;
  const details = new Map<string, Location>();
  if (site.location?.id && site.details)
    details.set(site.location.id, site.details);
  await Promise.all(
    site.locations.slice(0, mostHours).map(async ({ id }) => {
      if (!id || details.has(id)) return;
      // A card without hours is better than no section.
      const found = await getLocation(id).then(
        (response) => response.data,
        () => undefined,
      );
      if (found) details.set(id, found);
    }),
  );
  return <LocationsView {...props} details={details} />;
}

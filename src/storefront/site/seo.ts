import type { Metadata, MetadataRoute } from "next";
import type {
  Location,
  LocationSummary,
  PublicMenu,
} from "@/api/generated/model";
import type { Site } from "@/storefront/sections/types";
import { pages } from "./pages";

// What search engines and link previews are told about a restaurant's site.
// Every value comes from that restaurant: its name, its own words, its
// photos, its locations. Nothing here names the platform.

const https = (url: string | undefined) =>
  url && /^https:\/\/[^\s/?#]/.test(url) ? url : undefined;
const clip = (text: string, most: number) =>
  text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text;

/** Where the restaurant is, for a description: "Springfield" or two cities. */
function cities(locations: LocationSummary[]) {
  const names = [
    ...new Set(locations.map((one) => one.address?.city).filter(Boolean)),
  ];
  if (names.length === 0 || names.length > 3) return "";
  return ` in ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`}`;
}

/** One or two sentences on what the site is for, in the restaurant's words first. */
export function siteDescription(site: Site): string {
  const own = site.config.content.top.text ?? site.details?.description;
  if (own) return clip(own.replace(/\s+/g, " ").trim(), 160);
  const { location } = site;
  const ways = [
    location?.acceptsPickup !== false && "pickup",
    location?.acceptsDelivery && "delivery",
  ].filter(Boolean);
  return clip(
    `Order online from ${site.name}${cities(site.locations)}${ways.length ? ` for ${ways.join(" or ")}` : ""}. See the menu, hours and how to find us.`,
    160,
  );
}

/** The picture a shared link shows: the top photo, a location's, or the logo. */
export function sitePicture(site: Site): string | undefined {
  return (
    https(site.config.content.top.imageUrls[0]) ??
    https(site.details?.imageUrl) ??
    https(site.location?.imageUrl) ??
    https(site.restaurant.branding?.logoUrl)
  );
}

/**
 * The metadata every guest page starts from. A page gives its own title and
 * description; the rest follows. `origin` is the restaurant's main address.
 */
export function siteMetadata(site: Site, origin: string | undefined): Metadata {
  const description = siteDescription(site);
  const picture = sitePicture(site);
  const logo = https(site.restaurant.branding?.logoUrl);
  const home = `${site.name}${cities(site.locations)} · Order online`;
  return {
    ...(origin ? { metadataBase: new URL(origin) } : {}),
    title: { default: home, template: `%s · ${site.name}` },
    description,
    applicationName: site.name,
    // Each page names itself, at the main address and without its query.
    alternates: { canonical: "./" },
    openGraph: {
      type: "website",
      siteName: site.name,
      title: home,
      description,
      url: "./",
      locale: "en_US",
      ...(picture ? { images: [{ url: picture, alt: site.name }] } : {}),
    },
    twitter: {
      card: picture ? "summary_large_image" : "summary",
      title: home,
      description,
      ...(picture ? { images: [picture] } : {}),
    },
    // The restaurant's own mark in the tab and on a phone's home screen.
    ...(logo ? { icons: { icon: logo, apple: logo } } : {}),
  };
}

/** The pages a guest reaches without an account or an order: these are found. */
export function publicPaths(site: Site): string[] {
  return [
    pages.home,
    pages.menu,
    site.locations.length > 1 ? pages.locate : undefined,
    site.reservations ? pages.reserve : undefined,
    site.giftCards ? pages.giftCards : undefined,
    pages.contact,
  ].filter((path): path is string => Boolean(path));
}

/** Account, checkout, order and admin pages, and everything behind a token. */
export const privatePaths = [
  "/account",
  "/admin",
  "/api/",
  "/cart",
  "/checkout",
  "/orders",
  "/reservations",
  "/sign-in",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/confirm-email",
  "/accept-invite",
  "/preview",
  "/order-proof",
  "/app-check",
];

export function siteSitemap(site: Site, origin: string): MetadataRoute.Sitemap {
  const changed = site.config.publishedAt
    ? new Date(site.config.publishedAt)
    : undefined;
  return publicPaths(site).map((path) => ({
    url: new URL(path, origin).toString(),
    ...(changed ? { lastModified: changed } : {}),
    changeFrequency: path === pages.menu ? "daily" : "weekly",
    priority: path === pages.home ? 1 : path === pages.menu ? 0.9 : 0.6,
  }));
}

/** Only a production site is open to search engines, and only its public pages. */
export function siteRobots(
  origin: string | undefined,
  production: boolean,
): MetadataRoute.Robots {
  if (!production || !origin)
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: privatePaths }],
    sitemap: new URL("/sitemap.xml", origin).toString(),
    host: origin,
  };
}

const dayNames: Record<string, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};
const clock = (time: string | undefined) =>
  /^\d{2}:\d{2}/.test(time ?? "") ? (time as string).slice(0, 5) : undefined;

/**
 * Open the whole day: from midnight to midnight. Google reads "00:00 to
 * 00:00" as closed all day, and documents "00:00 to 23:59" for open all day.
 */
const allDay = (window: { opensAt?: string; closesAt?: string }) =>
  clock(window.opensAt) === "00:00" &&
  ["00:00", "24:00"].includes(clock(window.closesAt) ?? "");

type Thing = Record<string, unknown>;
/** Leaves out what the restaurant has not filled in. */
const filled = (thing: Thing): Thing =>
  Object.fromEntries(
    Object.entries(thing).filter(
      ([, value]) =>
        value !== undefined &&
        value !== "" &&
        !(Array.isArray(value) && value.length === 0),
    ),
  );

function geo(location: LocationSummary): Thing | undefined {
  const latitude = Number(location.coordinates?.latitude ?? Number.NaN);
  const longitude = Number(location.coordinates?.longitude ?? Number.NaN);
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? { "@type": "GeoCoordinates", latitude, longitude }
    : undefined;
}

/** One location as schema.org's Restaurant. No ratings: see DS-33. */
function restaurantThing(
  site: Site,
  origin: string,
  location: LocationSummary,
  details: Location | undefined,
): Thing {
  const address = location.address;
  const social = details?.socialLinks;
  const picture = https(details?.imageUrl) ?? https(location.imageUrl);
  return filled({
    "@type": "Restaurant",
    "@id": `${origin}/#location-${location.id}`,
    name:
      site.locations.length > 1 && location.name
        ? `${site.name} · ${location.name}`
        : site.name,
    url: new URL(pages.home, origin).toString(),
    image: picture ?? sitePicture(site),
    logo: https(site.restaurant.branding?.logoUrl),
    description: details?.description,
    telephone: location.phone,
    email: details?.email,
    address:
      address?.line1 && address.city
        ? filled({
            "@type": "PostalAddress",
            streetAddress: [address.line1, address.line2]
              .filter(Boolean)
              .join(", "),
            addressLocality: address.city,
            addressRegion: address.region,
            postalCode: address.postalCode,
            addressCountry: address.countryCode,
          })
        : undefined,
    geo: geo(location),
    openingHoursSpecification: (details?.weeklyHours ?? []).flatMap(
      (window) => {
        const day = dayNames[window.day ?? ""];
        const opens = clock(window.opensAt);
        const closes = allDay(window) ? "23:59" : clock(window.closesAt);
        return day && opens && closes
          ? [
              {
                "@type": "OpeningHoursSpecification",
                dayOfWeek: `https://schema.org/${day}`,
                opens,
                closes,
              },
            ]
          : [];
      },
    ),
    currenciesAccepted: details?.currency,
    hasMenu: new URL(pages.menu, origin).toString(),
    acceptsReservations:
      location.id === site.location?.id && site.reservations
        ? new URL(pages.reserve ?? pages.home, origin).toString()
        : undefined,
    sameAs: [social?.website, social?.instagram, social?.facebook, social?.x]
      .map(https)
      .filter(Boolean),
  });
}

/**
 * The home page's data for search engines: each location as a Restaurant,
 * with the hours of the one whose details this page has.
 */
export function restaurantJsonLd(site: Site, origin: string): Thing {
  return {
    "@context": "https://schema.org",
    "@graph": site.locations
      .filter((location) => location.id)
      .slice(0, 20)
      .map((location) =>
        restaurantThing(
          site,
          origin,
          location,
          location.id === site.location?.id ? site.details : undefined,
        ),
      ),
  };
}

/** The live menu as schema.org's Menu, with each dish's price as the server has it. */
export function menuJsonLd(
  site: Site,
  origin: string,
  menu: PublicMenu | undefined,
): Thing | undefined {
  const currency = site.details?.currency;
  const sections = (menu?.categories ?? []).flatMap((category) => {
    const items = (category.items ?? []).flatMap((item) =>
      item.name
        ? [
            filled({
              "@type": "MenuItem",
              name: item.name,
              description: item.description,
              image: https(item.imageUrl),
              offers:
                item.price && currency && /^\d+(\.\d+)?$/.test(item.price)
                  ? {
                      "@type": "Offer",
                      price: item.price,
                      priceCurrency: currency,
                      availability:
                        item.available === false
                          ? "https://schema.org/OutOfStock"
                          : "https://schema.org/InStock",
                    }
                  : undefined,
            }),
          ]
        : [],
    );
    return items.length > 0
      ? [
          filled({
            "@type": "MenuSection",
            name: category.name ?? "Menu",
            description: category.description,
            hasMenuItem: items,
          }),
        ]
      : [];
  });
  if (sections.length === 0) return undefined;
  return {
    "@context": "https://schema.org",
    "@type": "Menu",
    "@id": `${origin}${pages.menu}#menu`,
    name: `${site.name} menu`,
    url: new URL(pages.menu, origin).toString(),
    inLanguage: "en",
    hasMenuSection: sections,
  };
}

/** JSON for a script tag. "<" is escaped so no text can close the tag. */
export const jsonLdText = (thing: Thing) =>
  JSON.stringify(thing).replace(/</g, "\\u003c");

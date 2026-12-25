import type { LocationSummary } from "@/api/generated/model";
import type { Site } from "@/storefront/sections/types";
import { loadTheme, type ThemeName } from "@/storefront/theme";
import type { SiteConfig } from "./config";
import { siteConfigFixture } from "./fixture";

/** Two sample locations. Test data, not a real restaurant's. */
export const locationsFixture: LocationSummary[] = [
  {
    id: "018f0000-0000-7000-8000-0000000000a1",
    slug: "riverside",
    name: "Riverside",
    address: {
      line1: "12 Sample Street",
      city: "Springfield",
      region: "IL",
      postalCode: "62701",
      countryCode: "US",
    },
    phone: "+12175550100",
    timeZone: "America/Chicago",
    acceptsPickup: true,
    acceptsDelivery: true,
    openNow: true,
    nextClosing: "2026-12-24T04:00:00Z",
  },
  {
    id: "018f0000-0000-7000-8000-0000000000a2",
    slug: "midtown",
    name: "Midtown",
    address: { line1: "40 Example Avenue", city: "Springfield" },
    phone: "+12175550101",
    timeZone: "America/Chicago",
    acceptsPickup: true,
    acceptsDelivery: false,
    openNow: false,
    nextOpening: "2026-12-24T17:00:00Z",
  },
];

/** A whole site for component tests and the builders' reference pages. */
export async function siteFixture(
  theme: ThemeName = "HIMAL",
  change: {
    look?: Partial<SiteConfig["look"]>;
    content?: Partial<SiteConfig["content"]>;
    locations?: LocationSummary[];
  } = {},
): Promise<Site> {
  const locations = change.locations ?? locationsFixture;
  return {
    config: {
      ...siteConfigFixture,
      look: { ...siteConfigFixture.look, theme, ...change.look },
      content: { ...siteConfigFixture.content, ...change.content },
    },
    theme: await loadTheme(theme),
    restaurant: {
      name: "Sample Kitchen",
      legal: {
        termsUrl: "https://example.test/terms",
        privacyUrl: "https://example.test/privacy",
      },
    },
    name: "Sample Kitchen",
    locations,
    location: locations[0],
    now: new Date("2026-12-23T18:00:00Z"),
  };
}

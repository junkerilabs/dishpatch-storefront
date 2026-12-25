import { cache } from "react";
import {
  getLocation,
  listLocations,
} from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import type { Site } from "@/storefront/sections/types";
import { loadTheme } from "@/storefront/theme";
import type { SiteConfig } from "./config";
import { getSiteConfig } from "./get-site-config";
import { getRestaurant } from "./restaurant";

/** Everything a guest page is drawn from, for a design that may be a draft. */
export async function siteFor(config: SiteConfig): Promise<Site> {
  const [restaurant, locations, theme] = await Promise.all([
    getRestaurant(),
    listLocations().then((response) => response.data.content ?? []),
    loadTheme(config.look.theme),
  ]);
  const location = locations[0];
  // A footer without hours is better than no page.
  const details = location?.id
    ? await getLocation(location.id).then(
        (response) => response.data,
        () => undefined,
      )
    : undefined;
  return {
    config,
    theme,
    restaurant,
    name: restaurant.name ?? "",
    locations,
    location,
    details,
    // Read after the backend answered, so this is a real request's time.
    now: new Date(),
  };
}

/** The same, for the published design. Loaded once a request. */
export const getSite = cache(async () => siteFor(await getSiteConfig()));

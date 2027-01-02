import { cookies, headers } from "next/headers";
import { cache } from "react";
import { getGiftCardOffer } from "@/api/generated/endpoints/gift-card-shop-controller/gift-card-shop-controller";
import { getReservationOptions } from "@/api/generated/endpoints/guest-reservation-controller/guest-reservation-controller";
import {
  getLocation,
  listLocations,
} from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import { rememberLook } from "@/lib/system-page";
import { offerOf } from "@/storefront/gift-cards/gift-card-rules";
import {
  chosenLocation,
  locationCookie,
} from "@/storefront/locate/locate-rules";
import { ordersOff } from "@/storefront/ordering/payment-rules";
import type { Site } from "@/storefront/sections/types";
import { loadTheme } from "@/storefront/theme";
import type { SiteConfig } from "./config";
import { getSiteConfig } from "./get-site-config";
import { getRestaurant } from "./restaurant";
import { lookOf } from "./site-look";

/** Everything a guest page is drawn from, for a design that may be a draft. */
export async function siteFor(
  config: SiteConfig,
  /** The location the guest chose to order from, if any. */
  chosenId?: string,
): Promise<Site> {
  const [restaurant, locations, theme] = await Promise.all([
    getRestaurant(),
    listLocations({ size: 100 }).then(
      (response) => response.data.content ?? [],
    ),
    loadTheme(config.look.theme),
  ]);
  const location = chosenLocation(locations, chosenId);
  const [details, reservations, giftCards] = await Promise.all([
    // A footer without hours is better than no page.
    location?.id
      ? getLocation(location.id).then(
          (response) => response.data,
          () => undefined,
        )
      : undefined,
    // Without an answer the booking page and its links stay hidden.
    location?.id
      ? getReservationOptions(location.id).then(
          (response) => response.data.enabled === true,
          () => false,
        )
      : false,
    // The same for gift cards.
    location?.id
      ? getGiftCardOffer(location.id).then(
          (response) => offerOf(response.data),
          () => undefined,
        )
      : undefined,
  ]);
  return {
    config,
    reservations,
    giftCards,
    theme,
    restaurant,
    name: restaurant.name ?? "",
    locations,
    location,
    details,
    ordersOff: ordersOff(details),
    // Read after the backend answered, so this is a real request's time.
    now: new Date(),
  };
}

/** The same, for the published design. Loaded once a request. */
export const getSite = cache(async () => {
  const [config, kept, sent] = await Promise.all([
    getSiteConfig(),
    cookies(),
    headers(),
  ]);
  const site = await siteFor(config, kept.get(locationCookie)?.value);
  // For the pages that must be drawn when the backend stops answering.
  rememberLook(sent.get("host"), lookOf(site));
  return site;
});

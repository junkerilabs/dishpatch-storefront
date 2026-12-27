"use client";

import { useQueries } from "@tanstack/react-query";
import { getListMenuCategoriesQueryOptions } from "@/api/generated/endpoints/menu-category-controller/menu-category-controller";
import { getListMenuItemsQueryOptions } from "@/api/generated/endpoints/menu-item-controller/menu-item-controller";
import { useGetLocation } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import type { CategoryResponse, ItemResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
import { useMyLocations, useScreenLocation } from "../locations";
import { atLeast } from "../permissions";
import type { Words } from "./promo-rules";

/**
 * What the promo screens need around a code: who is looking, the time zone
 * its dates are in, the currency, and the menu and locations it can name.
 */
export function usePromoSetting({ menu = true }: { menu?: boolean } = {}) {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const owner = atLeast(profile, "OWNER");
  const { location, ready } = useScreenLocation();
  const { locations, loading } = useMyLocations(profile);
  // Codes belong to the whole business. Their dates are on the clock of the
  // location on screen, or the first one when every location is.
  const home = location ?? locations[0];
  const timeZone = home?.timeZone ?? "UTC";
  const place = useGetLocation(home?.id ?? "", {
    query: { enabled: Boolean(home?.id) },
  }).data?.data;

  const wanted = owner && menu && ready && !loading;
  // The shared menu, then each location's own.
  const parts = [undefined, ...locations.map(({ id }) => id)];
  const categoryLists = useQueries({
    queries: parts.map((locationId) => ({
      ...getListMenuCategoriesQueryOptions(
        locationId ? { locationId } : undefined,
      ),
      enabled: wanted,
    })),
  });
  const categories: CategoryResponse[] = categoryLists
    .flatMap((list) => list.data?.data ?? [])
    .filter((category) => !category.archived);
  const itemLists = useQueries({
    queries: categories.map((category) => ({
      ...getListMenuItemsQueryOptions({ categoryId: category.id ?? "" }),
      enabled: wanted,
    })),
  });
  const items: ItemResponse[] = itemLists
    .flatMap((list) => list.data?.data ?? [])
    .filter((item) => !item.archived);

  const words: Words = {
    currency: place?.currency,
    timeZone,
    itemName: (id) => items.find((item) => item.id === id)?.name,
    categoryName: (id) =>
      categories.find((category) => category.id === id)?.name,
    locationName: (id) => locations.find((entry) => entry.id === id)?.name,
  };
  return {
    owner,
    signedIn: session.status === "signedIn",
    ready: ready && !loading,
    timeZone,
    /** "Downtown": whose clock the dates are on. */
    clockOf: home?.name,
    locations,
    categories,
    items,
    menuLoading:
      wanted &&
      (categoryLists.some((list) => list.isPending) ||
        itemLists.some((list) => list.isPending)),
    words,
  };
}

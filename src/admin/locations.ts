"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useListAdminLocations } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import type { LocationSummary, ProfileResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
import { formatDate } from "@/lib/format";
import { fullPage, useEveryLocation } from "./every-page";
import {
  locationsFor,
  printersOnly,
  sectionAt,
  worksHere,
} from "./permissions";

/**
 * The restaurant's locations this person may pick, by name. An operator who
 * gets only the printers reads the admin's own list: the backend refuses
 * them the public one. It does not say whether a location is open now.
 */
export function useMyLocations(profile: ProfileResponse | undefined) {
  const fromAdmin = printersOnly(profile);
  const open = useEveryLocation(!fromAdmin);
  const admin = useListAdminLocations(
    { size: fullPage },
    { query: { enabled: fromAdmin } },
  );
  const query = fromAdmin ? admin : open;
  const all: LocationSummary[] = query.data?.data.content ?? [];
  return {
    locations: locationsFor(profile, all).sort((a, b) =>
      (a.name ?? "").localeCompare(b.name ?? ""),
    ),
    loading: query.isPending,
    error: query.error,
    retry: () => void query.refetch(),
  };
}

/** Whether whoever is signed in works at the restaurant: see `worksHere`. */
export function useWorksHere() {
  const session = useSession();
  return session.status === "signedIn" && worksHere(session.profile);
}

export type Chosen = {
  /** The location in the address, if it is one this person may pick. */
  location: LocationSummary | undefined;
  /** True when the screen shows every location the person may pick. */
  all: boolean;
};

/**
 * Which location the address names. No `?location=` means all of them, where
 * the screen can show that; elsewhere, and for a location that is not this
 * person's, the first of theirs.
 */
export function chooseLocation(
  locations: readonly LocationSummary[],
  asked: string | null,
  allowsAll: boolean,
): Chosen {
  const named = locations.find((location) => location.id === asked);
  if (named) return { location: named, all: false };
  if (allowsAll && locations.length !== 1)
    return { location: undefined, all: true };
  return { location: locations[0], all: false };
}

export function useChosenLocation(locations: readonly LocationSummary[]) {
  const asked = useSearchParams().get("location");
  const section = sectionAt(usePathname());
  return chooseLocation(locations, asked, section?.allLocations ?? true);
}

/** An address under /admin that keeps the chosen location. */
export function adminHref(path: string, locationId: string | undefined) {
  return locationId
    ? `/admin${path}?location=${encodeURIComponent(locationId)}`
    : `/admin${path}`;
}

const time = (instant: string | undefined, zone: string | undefined) =>
  formatDate(instant, zone, { hour: "numeric", minute: "2-digit" });
const dayAndTime = (instant: string | undefined, zone: string | undefined) =>
  formatDate(instant, zone, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/**
 * "Open now · closes 10:00 PM", in the location's own time. Open with no
 * closing time is the backend's way of saying the location does not close.
 */
export function openLine(location: LocationSummary): string {
  if (location.openNow) {
    const closes = time(location.nextClosing, location.timeZone);
    return closes ? `Open now · closes ${closes}` : "Open 24 hours";
  }
  const opens = dayAndTime(location.nextOpening, location.timeZone);
  if (location.paused)
    return opens
      ? `Online orders paused · back ${opens}`
      : "Online orders paused";
  return opens ? `Closed · opens ${opens}` : "Closed";
}

/** The same for several locations: "2 of 3 locations open". */
export function openLineForAll(locations: readonly LocationSummary[]): string {
  const open = locations.filter((location) => location.openNow).length;
  if (locations.length === 0) return "No locations";
  if (open === locations.length)
    return locations.length === 2
      ? "Both locations open"
      : "All locations open";
  if (open === 0)
    return locations.length === 2
      ? "Both locations closed"
      : "All locations closed";
  return `${open} of ${locations.length} locations open`;
}

/**
 * The location a screen should ask the backend about: the one in the
 * address, or the person's only one. `locationId` is undefined when the
 * screen shows all of them. Until `ready`, ask for nothing: the answer could
 * be another location's.
 */
export function useScreenLocation() {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const { locations, loading } = useMyLocations(profile);
  const chosen = useChosenLocation(locations);
  return {
    locationId: chosen.location?.id,
    location: chosen.location,
    /** Where "today" is read: the first location's zone when all are shown. */
    timeZone: (chosen.location ?? locations[0])?.timeZone,
    /** Every location the person works at, for an order's own time zone. */
    locations,
    all: chosen.all,
    ready: !loading,
  };
}

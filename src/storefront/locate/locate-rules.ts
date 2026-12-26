import type { LocationSummary } from "@/api/generated/model";

/** The cookie that holds the location a guest chose to order from. */
export const locationCookie = "dp_location";
const idShape =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The location this visit orders from: the one the guest chose, if the
 * restaurant still has it, and otherwise the first. With one location there
 * is nothing to choose.
 */
export function chosenLocation<T extends { id?: string }>(
  locations: T[],
  chosenId: string | undefined,
): T | undefined {
  return (
    (chosenId && idShape.test(chosenId)
      ? locations.find((location) => location.id === chosenId)
      : undefined) ?? locations[0]
  );
}

/**
 * The cookie that keeps the choice: for this visit only, or for a year when
 * the guest asked for it to be remembered.
 */
export function choiceCookie(locationId: string, remember: boolean) {
  if (!idShape.test(locationId)) return undefined;
  return `${locationCookie}=${locationId}; Path=/; SameSite=Lax${
    remember ? "; Max-Age=31536000" : ""
  }`;
}

type Point = { latitude: number; longitude: number };

const pointOf = (location: LocationSummary): Point | undefined => {
  const latitude = Number(location.coordinates?.latitude);
  const longitude = Number(location.coordinates?.longitude);
  return location.coordinates?.latitude &&
    location.coordinates.longitude &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude)
    ? { latitude, longitude }
    : undefined;
};

/** Miles between two points on the globe, as the crow flies. */
export function milesBetween(a: Point, b: Point) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

/** "0.8 mi", "12 mi". */
export const milesLabel = (miles: number) =>
  `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;

/**
 * The locations nearest first, each with its distance. A location whose
 * position is not known keeps its place after the others. Without the
 * guest's position the restaurant's own order stays.
 */
export function nearestFirst(
  locations: LocationSummary[],
  from: Point | undefined,
): { location: LocationSummary; miles?: number }[] {
  const all = locations.map((location, index) => {
    const point = from && pointOf(location);
    return {
      location,
      index,
      miles: from && point ? milesBetween(from, point) : undefined,
    };
  });
  if (!from) return all.map(({ location }) => ({ location }));
  return all
    .sort(
      (a, b) =>
        (a.miles ?? Number.POSITIVE_INFINITY) -
          (b.miles ?? Number.POSITIVE_INFINITY) || a.index - b.index,
    )
    .map(({ location, miles }) => ({ location, miles }));
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * The locations whose name or address has every word the guest typed, such
 * as a city or a postal code. The page has no way to turn an address into a
 * position, so it searches the words and leaves distance to the button.
 */
export function searchLocations<T extends LocationSummary>(
  locations: T[],
  typed: string,
): T[] {
  const words = plain(typed)
    .split(/[\s,]+/)
    .filter(Boolean);
  if (words.length === 0) return locations;
  return locations.filter((location) => {
    const { address } = location;
    const text = plain(
      [
        location.name,
        address?.line1,
        address?.line2,
        address?.city,
        address?.region,
        address?.postalCode,
      ]
        .filter(Boolean)
        .join(" "),
    );
    return words.every((word) => text.includes(word));
  });
}

/** The locations that hand orders over, or that deliver. */
export const offering = <T extends LocationSummary>(
  locations: T[],
  way: "PICKUP" | "DELIVERY",
): T[] =>
  locations.filter((location) =>
    way === "DELIVERY"
      ? location.acceptsDelivery === true
      : location.acceptsPickup !== false,
  );

import type {
  AdminLocation,
  DeliveryCheckResponse,
  DeliveryZoneRequest,
  DeliveryZoneResponse,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatMoney } from "@/lib/money";

// The rules of delivery zones, as the backend keeps them. A zone is a
// distance from the location or a drawn area, with its own fee and smallest
// order; one left empty uses the location's. Where zones overlap, a guest
// gets the one with the lowest fee, and checkout moves to the next when the
// order is below that zone's smallest order.

export const MOST_ZONES = 20;
export const MAX_RADIUS_METERS = 100_000;
export const NAME_MAX = 100;
export const MOST_CORNERS = 500;

export type Point = { latitude: number; longitude: number };
export type Unit = "miles" | "km";
const metersIn: Record<Unit, number> = { miles: 1609.344, km: 1000 };

/** Miles where people measure roads in miles, kilometres everywhere else. */
export const unitFor = (countryCode: string | undefined): Unit =>
  ["US", "GB", "LR", "MM"].includes(countryCode ?? "") ? "miles" : "km";

/** A typed distance in metres, or nothing when it does not read. */
export function metersOf(distance: string, unit: Unit): number | undefined {
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(distance.trim())) return undefined;
  const meters = Math.round(Number(distance) * metersIn[unit]);
  return meters >= 1 ? meters : undefined;
}

/** Metres as the distance to type: at most two decimals, none when whole. */
export const distanceOf = (meters: number, unit: Unit) =>
  String(Math.round((meters / metersIn[unit]) * 100) / 100);

const unitWords = (amount: string, unit: Unit) =>
  unit === "km" ? "km" : amount === "1" ? "mile" : "miles";

/** "Up to 2 miles", or "A drawn area". */
export function reachWords(zone: DeliveryZoneResponse, unit: Unit) {
  if (zone.kind === "AREA") return "A drawn area";
  if (!zone.radiusMeters) return "Other";
  const amount = distanceOf(zone.radiusMeters, unit);
  return `Up to ${amount} ${unitWords(amount, unit)}`;
}

/** The fee and smallest order a zone charges, with the location's where its own is empty. */
export function termsOf(zone: DeliveryZoneResponse, place: AdminLocation) {
  const currency = place.currency ?? "USD";
  const fee = zone.deliveryFee ?? place.deliveryFee ?? "0";
  const minimum =
    zone.minOrderAmount ??
    place.deliveryMinOrderAmount ??
    place.minOrderAmount ??
    "0";
  return {
    fee,
    minimum,
    feeWords: formatMoney({ amount: fee, currency }),
    minimumWords: formatMoney({ amount: minimum, currency }),
    ownFee: zone.deliveryFee !== undefined && zone.deliveryFee !== null,
    ownMinimum:
      zone.minOrderAmount !== undefined && zone.minOrderAmount !== null,
  };
}

export const OVERLAP_RULE =
  "Where zones overlap, a guest gets the one with the lowest delivery fee. If their order is below that zone’s smallest order, checkout uses the next cheapest zone whose smallest order they meet.";

/**
 * What the overlap rule does to zones set by distance, which all start at
 * the location: a wider zone that is cheaper takes over a narrower one.
 */
export function overlapNotes(
  zones: readonly DeliveryZoneResponse[],
  place: AdminLocation,
): string[] {
  const rings = zones
    .filter((zone) => zone.kind === "RADIUS" && zone.radiusMeters)
    .sort((a, b) => (a.radiusMeters ?? 0) - (b.radiusMeters ?? 0));
  const notes: string[] = [];
  for (const [index, inner] of rings.entries()) {
    const mine = Number(termsOf(inner, place).fee);
    const cheaper = rings
      .slice(index + 1)
      .filter((outer) => Number(termsOf(outer, place).fee) < mine)
      .sort(
        (a, b) => Number(termsOf(a, place).fee) - Number(termsOf(b, place).fee),
      )[0];
    if (cheaper)
      notes.push(
        `${cheaper.name} reaches further than ${inner.name} and costs less, so guests inside ${inner.name} pay ${cheaper.name}’s ${termsOf(cheaper, place).feeWords} unless their order is below its smallest order.`,
      );
  }
  return notes;
}

export type ZoneForm = {
  name: string;
  kind: "RADIUS" | "AREA";
  /** In the location's unit, as typed. */
  distance: string;
  boundary: Point[];
  fee: string;
  minimum: string;
};

export const emptyZone: ZoneForm = {
  name: "",
  kind: "RADIUS",
  distance: "",
  boundary: [],
  fee: "",
  minimum: "",
};

export function formOf(zone: DeliveryZoneResponse, unit: Unit): ZoneForm {
  return {
    name: zone.name ?? "",
    kind: zone.kind === "AREA" ? "AREA" : "RADIUS",
    distance: zone.radiusMeters ? distanceOf(zone.radiusMeters, unit) : "",
    boundary: (zone.boundary ?? []).map((corner) => ({
      latitude: Number(corner.latitude),
      longitude: Number(corner.longitude),
    })),
    fee: zone.deliveryFee ?? "",
    minimum: zone.minOrderAmount ?? "",
  };
}

const money = /^\d{1,10}(\.\d{1,2})?$/;
export type ZoneErrors = Partial<
  Record<"name" | "distance" | "boundary" | "fee" | "minimum", string>
>;

export function checkZone(
  form: ZoneForm,
  unit: Unit,
  others: readonly DeliveryZoneResponse[],
): ZoneErrors {
  const errors: ZoneErrors = {};
  const name = form.name.trim();
  if (!name) errors.name = "Give the zone a name, such as Zone A.";
  else if (name.length > NAME_MAX)
    errors.name = `Use ${NAME_MAX} characters or fewer.`;
  else if (
    others.some((zone) => zone.name?.toLowerCase() === name.toLowerCase())
  )
    errors.name = "Another zone already has this name.";
  if (form.kind === "RADIUS") {
    const meters = metersOf(form.distance, unit);
    if (meters === undefined)
      errors.distance = `Enter the distance in ${unit}, such as 2 or 2.5.`;
    else if (meters > MAX_RADIUS_METERS)
      errors.distance = `A zone reaches ${distanceOf(MAX_RADIUS_METERS, unit)} ${unit} at most.`;
  } else if (form.boundary.length < 3)
    errors.boundary = "An area needs at least three corners.";
  else if (form.boundary.length > MOST_CORNERS)
    errors.boundary = `An area has ${MOST_CORNERS} corners at most.`;
  if (form.fee.trim() && !money.test(form.fee.trim()))
    errors.fee = "Enter an amount, such as 3.99, or leave this empty.";
  if (form.minimum.trim() && !money.test(form.minimum.trim()))
    errors.minimum = "Enter an amount, such as 15, or leave this empty.";
  return errors;
}

export function requestOf(form: ZoneForm, unit: Unit): DeliveryZoneRequest {
  return {
    name: form.name.trim(),
    kind: form.kind,
    ...(form.kind === "RADIUS"
      ? { radiusMeters: metersOf(form.distance, unit) }
      : { boundary: form.boundary }),
    ...(form.fee.trim() ? { deliveryFee: form.fee.trim() } : {}),
    ...(form.minimum.trim() ? { minOrderAmount: form.minimum.trim() } : {}),
  };
}

/** Whether two readings of a zone are the same zone, unchanged. */
export const sameZone = (a: DeliveryZoneResponse, b: DeliveryZoneResponse) =>
  JSON.stringify(requestParts(a)) === JSON.stringify(requestParts(b));
const requestParts = (zone: DeliveryZoneResponse) => [
  zone.name,
  zone.kind,
  zone.radiusMeters ?? null,
  (zone.boundary ?? []).map((corner) => [
    Number(corner.latitude),
    Number(corner.longitude),
  ]),
  zone.deliveryFee ?? null,
  zone.minOrderAmount ?? null,
];

/** Where a location is on the map, if it has been placed. */
export function pointOf(place: AdminLocation): Point | undefined {
  const latitude = Number(place.latitude);
  const longitude = Number(place.longitude);
  return place.latitude &&
    place.longitude &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude)
    ? { latitude, longitude }
    : undefined;
}

/**
 * Six corners around a point, a given distance away: the area a new drawn
 * zone starts as, for its corners to be dragged into place.
 */
export function startingArea(center: Point, meters = 2000): Point[] {
  const perDegree = 111_320;
  const shrink = Math.cos((center.latitude * Math.PI) / 180) || 1;
  return [0, 60, 120, 180, 240, 300].map((degrees) => {
    const angle = (degrees * Math.PI) / 180;
    return {
      latitude: round6(
        center.latitude + (meters * Math.cos(angle)) / perDegree,
      ),
      longitude: round6(
        center.longitude + (meters * Math.sin(angle)) / (perDegree * shrink),
      ),
    };
  });
}
const round6 = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

/** How far in the map should show for a zone that reaches this many metres. */
export const zoomFor = (meters: number) =>
  Math.max(
    3,
    Math.min(16, Math.round(14 - Math.log2(Math.max(meters, 250) / 1000))),
  );

/** What "Try an address" found, in plain words. */
export function checkWords(answer: DeliveryCheckResponse): {
  tone: "ok" | "warn";
  title: string;
  text: string;
} {
  if (!answer.deliverable)
    return answer.reason === "DELIVERY_NOT_OFFERED"
      ? {
          tone: "warn",
          title: "No delivery",
          text: "Delivery is switched off at this location, so no address gets it.",
        }
      : {
          tone: "warn",
          title: "Outside every zone",
          text: "A guest at this address can order pickup, and cannot order delivery.",
        };
  const fee = answer.deliveryFee ? formatMoney(answer.deliveryFee) : "";
  const minimum = answer.minOrderAmount
    ? formatMoney(answer.minOrderAmount)
    : "";
  return {
    tone: "ok",
    title: answer.zone?.name ?? "Delivers here",
    text: `A guest at this address pays a ${fee} delivery fee, with a smallest order of ${minimum}.`,
  };
}

/** The backend's refusals this screen can explain better than a code. */
export function zoneProblem(error: unknown): string | undefined {
  if (!(error instanceof ApiProblem)) return undefined;
  switch (error.code) {
    case "DELIVERY_ZONE_NAME_TAKEN":
      return "Another zone already has this name. Choose another.";
    case "DELIVERY_ZONE_LIMIT_REACHED":
      return `A location has ${MOST_ZONES} delivery zones at most. Remove one first.`;
    case "INVALID_DELIVERY_ZONE":
      return "The area’s edges cross, or it has too few corners. Drag the corners so no edge crosses another.";
    default:
      return undefined;
  }
}

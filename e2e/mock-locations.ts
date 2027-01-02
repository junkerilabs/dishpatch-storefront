// The stand-in backend's part for a location's own settings (DS-71): its
// details, weekly hours, special days, early closure, opening and archiving.
// It follows the backend's controller: managers and owners read and change
// a location, only an owner opens or archives one, and a change to the
// location or its weekly hours needs the version last read in If-Match.
import type { Call } from "./mock-settings";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;
const zone = "America/Chicago";

type Special = {
  date: string;
  opensAt?: string;
  closesAt?: string;
  note?: string;
};
type Place = Record<string, unknown> & {
  id: string;
  name: string;
  version: number;
  weeklyHours: object[];
};

const seed = (slug: string): Place[] => [
  {
    id: uuid(9),
    version: 1,
    slug: "downtown",
    name: "Downtown",
    timeZone: zone,
    currency: "USD",
    latitude: "39.8017",
    longitude: "-89.6436",
    orderPrefix: "DT-",
    phone: "+12175550142",
    address: {
      line1: "214 Alder Street",
      city: "Springfield",
      region: "IL",
      postalCode: "62701",
      countryCode: "US",
    },
    taxRate: "0.0825",
    restaurantFee: "0.00",
    deliveryFee: "3.99",
    minOrderAmount: "10.00",
    preparationMinutes: 20,
    pickupPreparationMinutes: 20,
    deliveryPreparationMinutes: 35,
    lastOrderBufferMinutes: 15,
    acceptsPickup: true,
    acceptsDelivery: true,
    acceptingOrders: true,
    autoAcceptOrders: true,
    cateringInquiries: false,
    settings: {
      sendOrderEmails: true,
      scheduledOrders: { enabled: true, daysAhead: 2 },
      paymentMethods: {
        online: false,
        cashOnPickup: true,
        cashOnDelivery: true,
      },
      tips: { enabled: true, percentages: [10, 15, 20] },
      socialLinks: { instagram: "https://instagram.example.test/demo" },
    },
    weeklyHours: ["SATURDAY", "SUNDAY"].map((day) => ({
      day,
      opensAt: "10:00:00",
      closesAt: "21:30:00",
    })),
  },
  // Only the demo restaurant has a second location.
  ...(slug === "demo"
    ? [
        {
          id: uuid(10),
          version: 1,
          slug: "riverside",
          name: "Riverside",
          timeZone: zone,
          currency: "USD",
          orderPrefix: "RS-",
          phone: "+12175550142",
          address: {
            line1: "40 River Road",
            city: "Springfield",
            region: "IL",
            postalCode: "62701",
            countryCode: "US",
          },
          taxRate: "0.0825",
          restaurantFee: "0.00",
          deliveryFee: "0.00",
          minOrderAmount: "0.00",
          preparationMinutes: 25,
          lastOrderBufferMinutes: 0,
          acceptsPickup: true,
          acceptsDelivery: false,
          acceptingOrders: true,
          autoAcceptOrders: true,
          settings: {
            sendOrderEmails: true,
            paymentMethods: { online: false, cashOnPickup: true },
            tips: { enabled: false, percentages: [] },
            socialLinks: {},
          },
          weeklyHours: [],
        },
      ]
    : []),
];

type Zone = Record<string, unknown> & {
  id: string;
  name: string;
  version: number;
  deliveryFee?: string;
  minOrderAmount?: string;
};
const seedZones = (): Zone[] => [
  {
    id: uuid(801),
    version: 1,
    name: "Zone A",
    kind: "RADIUS",
    radiusMeters: 3219,
    deliveryFee: "3.99",
    minOrderAmount: "10.00",
  },
  {
    id: uuid(802),
    version: 1,
    name: "Zone B",
    kind: "RADIUS",
    radiusMeters: 6437,
    deliveryFee: "5.99",
    minOrderAmount: "25.00",
  },
];
/** Delivery zones by restaurant and location, once a test has asked. */
let zones = new Map<string, Zone[]>();
let zonesMade = 0;
/** The restaurants whose zones a test has changed. */
let zonesChanged = new Set<string>();

let places = new Map<string, Place[]>();
let special = new Map<string, Special[]>();
let archived = new Set<string>();
let made = 0;

export function resetLocations() {
  places = new Map();
  special = new Map();
  archived = new Set();
  ownTakeOffs.clear();
  made = 0;
  zones = new Map();
  zonesMade = 0;
  zonesChanged = new Set();
}

function zonesOf(slug: string, id: string) {
  const key = `${slug}:${id}`;
  let list = zones.get(key);
  if (!list) {
    list = id === uuid(9) ? seedZones() : [];
    zones.set(key, list);
  }
  return list;
}

/**
 * What a guest's address gets at the first location once a test has changed
 * its zones: the cheapest zone, or no delivery when there is none. The
 * stand-in has no map, so every address is inside every zone.
 */
export function zoneQuote(slug: string) {
  if (!zonesChanged.has(slug)) return undefined;
  const place = placesOf(slug).find((one) => one.id === uuid(9));
  const cheapest = [...zonesOf(slug, uuid(9))].sort(
    (a, b) =>
      Number(a.deliveryFee ?? place?.deliveryFee) -
      Number(b.deliveryFee ?? place?.deliveryFee),
  )[0];
  if (!cheapest)
    return { deliverable: false, reason: "OUTSIDE_DELIVERY_ZONES" };
  const usd = (amount: unknown) => ({
    amount: String(amount),
    currency: "USD",
  });
  return {
    deliverable: true,
    zone: { id: cheapest.id, name: cheapest.name },
    deliveryFee: usd(cheapest.deliveryFee ?? place?.deliveryFee),
    minOrderAmount: usd(cheapest.minOrderAmount ?? place?.minOrderAmount),
  };
}

function placesOf(slug: string) {
  let list = places.get(slug);
  if (!list) {
    list = seed(slug);
    places.set(slug, list);
  }
  return list;
}

/** Today's date on the locations' own calendar. */
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date());

/** What guests read about a location: its name, hours and special days. */
export function guestView(slug: string, id: string) {
  const place = placesOf(slug).find((one) => one.id === id);
  const days = special.get(`${slug}:${id}`) ?? [];
  const closedToday = days.some((day) => day.date === today() && !day.opensAt);
  return {
    gone: archived.has(`${slug}:${id}`),
    name: place?.name,
    weeklyHours: place?.weeklyHours,
    specialHours: days,
    // A day closed specially: closed now, open again tomorrow morning.
    ...(closedToday
      ? {
          closed: {
            openNow: false,
            nextOpening: new Date(Date.now() + 20 * 3_600_000).toISOString(),
          },
        }
      : {}),
  };
}

/** The locations opened in a test, as the guests' list shows them. */
export const openedLocations = (slug: string) =>
  placesOf(slug)
    .filter((place) => place.id !== uuid(9) && place.id !== uuid(10))
    .map((place) => ({
      id: place.id,
      name: place.name,
      address: place.address,
      timeZone: place.timeZone,
      openNow: false,
    }));

/** Where staff take sent dishes off without a manager, by location. */
const ownTakeOffs = new Map<string, boolean>();

const timeShape = /^([01]\d|2[0-3]):[0-5]\d(:00)?$/;

/**
 * Answers a call about a location's settings. `pauses` is the early
 * closures the order list also sets, by restaurant.
 */
export function locationRoutes(
  { route, method, body, slug, role, header, send, refuse }: Call,
  pauses: Map<string, string>,
): boolean {
  const path = route.split(" ")[1] ?? "";
  if (!path.startsWith("/admin/locations")) return false;
  // Staff neither read a location's settings nor pause it.
  if (role === "STAFF") {
    refuse(403, "FORBIDDEN");
    return true;
  }
  const list = placesOf(slug);
  const [, , , id, part, date] = path.split("/");
  const answer = (place: Place, status = 200) => {
    const { version, ...rest } = place;
    const closedUntil = place.id === uuid(9) ? pauses.get(slug) : undefined;
    send(
      status,
      { ...rest, ...(closedUntil ? { closedUntil } : {}) },
      { ETag: `"${version}"` },
    );
    return true;
  };
  const asked = () => JSON.parse(body || "{}");

  if (!id) {
    if (method === "GET") {
      send(200, {
        content: list.map(({ version: _version, ...rest }) => rest),
        page: {
          size: 50,
          number: 0,
          totalElements: list.length,
          totalPages: 1,
        },
      });
      return true;
    }
    if (method === "POST") {
      if (role !== "OWNER") {
        refuse(403, "FORBIDDEN");
        return true;
      }
      const request = asked();
      // An archived location's web name stays taken.
      if (
        list.some((one) => one.slug === request.slug) ||
        archived.has(`${slug}:${request.slug}`)
      ) {
        refuse(409, "LOCATION_SLUG_TAKEN");
        return true;
      }
      made += 1;
      const place: Place = {
        ...request,
        id: uuid(10 + made),
        version: 1,
        taxRate: "0",
        restaurantFee: "0.00",
        deliveryFee: "0.00",
        minOrderAmount: "0.00",
        preparationMinutes: 20,
        lastOrderBufferMinutes: 0,
        acceptsPickup: true,
        acceptsDelivery: false,
        acceptingOrders: true,
        autoAcceptOrders: true,
        settings: {
          sendOrderEmails: true,
          paymentMethods: { online: true },
          tips: { enabled: true, percentages: [15, 18, 20] },
          socialLinks: {},
        },
        weeklyHours: [],
      };
      list.push(place);
      return answer(place, 201);
    }
    return false;
  }

  const place = list.find((one) => one.id === id);
  if (!place) {
    refuse(404, "NOT_FOUND");
    return true;
  }
  /** Whether the call may go on: the version it read is still the newest. */
  const fresh = () => {
    const sent = header("if-match");
    if (!sent) {
      refuse(428, "PRECONDITION_REQUIRED");
      return false;
    }
    if (sent !== "*" && sent !== `"${place.version}"`) {
      refuse(412, "STALE_VERSION");
      return false;
    }
    return true;
  };

  if (!part) {
    if (method === "GET") return answer(place);
    if (method === "PUT") {
      if (!fresh()) return true;
      const request = asked();
      const {
        paymentMethods,
        tips,
        socialLinks,
        sendOrderEmails,
        scheduledOrders,
        ...rest
      } = request;
      // Only owners change the tax rate and the restaurant's fee.
      if (
        role !== "OWNER" &&
        (Number(rest.taxRate) !== Number(place.taxRate) ||
          Number(rest.restaurantFee) !== Number(place.restaurantFee))
      ) {
        refuse(403, "OWNERS_ONLY");
        return true;
      }
      Object.assign(place, rest, {
        settings: {
          paymentMethods,
          tips,
          socialLinks,
          sendOrderEmails,
          scheduledOrders,
        },
        version: place.version + 1,
      });
      return answer(place);
    }
    if (method === "DELETE") {
      if (role !== "OWNER") {
        refuse(403, "FORBIDDEN");
        return true;
      }
      if (!fresh()) return true;
      list.splice(list.indexOf(place), 1);
      archived.add(`${slug}:${place.id}`);
      archived.add(`${slug}:${place.slug}`);
      send(204);
      return true;
    }
    return false;
  }

  if (part === "take-off-approval") {
    if (role !== "OWNER") {
      refuse(403, "FORBIDDEN");
      return true;
    }
    const key = `${slug}:${id}`;
    if (method === "PUT") ownTakeOffs.set(key, !asked().needed);
    send(200, { needed: !ownTakeOffs.get(key) });
    return true;
  }

  if (part === "hours" && method === "PUT") {
    if (!fresh()) return true;
    const windows: { day: string; opensAt: string; closesAt: string }[] =
      asked().windows ?? [];
    const starts = new Set(windows.map((one) => `${one.day} ${one.opensAt}`));
    const bad = windows.some(
      (one) =>
        !timeShape.test(one.opensAt) ||
        !timeShape.test(one.closesAt) ||
        (one.opensAt === one.closesAt && !one.opensAt.startsWith("00:00")),
    );
    if (bad || starts.size !== windows.length) {
      refuse(400, "VALIDATION_FAILED", [
        { field: "windows", message: "must open and close at different times" },
      ]);
      return true;
    }
    place.weeklyHours = windows;
    place.version += 1;
    return answer(place);
  }

  if (part === "special-hours" && date) {
    const key = `${slug}:${place.id}`;
    const others = (special.get(key) ?? []).filter((day) => day.date !== date);
    if (method === "PUT") {
      const request = asked();
      if (Boolean(request.opensAt) !== Boolean(request.closesAt)) {
        refuse(400, "VALIDATION_FAILED", [
          { message: "give both times, or neither to close all day" },
        ]);
        return true;
      }
      special.set(
        key,
        [...others, { date, ...request }].sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      );
      send(204);
      return true;
    }
    if (method === "DELETE") {
      special.set(key, others);
      send(204);
      return true;
    }
    return false;
  }

  if (part === "closure") {
    if (method === "POST") {
      const sent = asked().until;
      const until = sent
        ? Date.parse(sent)
        : // No time: the rest of the location's day.
          Date.now() + 6 * 3_600_000;
      if (!(until > Date.now()) || until > Date.now() + 7 * 86_400_000) {
        refuse(422, "CLOSURE_TOO_LONG");
        return true;
      }
      pauses.set(slug, new Date(until).toISOString());
      place.version += 1;
      return answer(place);
    }
    if (method === "DELETE") {
      pauses.delete(slug);
      place.version += 1;
      return answer(place);
    }
    return false;
  }

  if (part === "maps-config" && method === "GET") {
    // The stand-in has no Google key, so zones are set without the map.
    send(200, {});
    return true;
  }

  if (part === "delivery-zones") {
    const list = zonesOf(slug, place.id);
    const zoneId = date;
    const shown = ({ version: _version, ...rest }: Zone) => rest;
    if (!zoneId && method === "GET") {
      // An array, as the backend answers.
      send(200, list.map(shown) as unknown as object);
      return true;
    }
    const request = method === "DELETE" ? {} : asked();
    const nameTaken = list.some(
      (zone) => zone.name === request.name && zone.id !== zoneId,
    );
    if (!zoneId && method === "POST") {
      if (list.length >= 20) {
        refuse(409, "DELIVERY_ZONE_LIMIT_REACHED");
        return true;
      }
      if (nameTaken) {
        refuse(409, "DELIVERY_ZONE_NAME_TAKEN");
        return true;
      }
      zonesMade += 1;
      const zone: Zone = { ...request, id: uuid(810 + zonesMade), version: 1 };
      list.push(zone);
      zonesChanged.add(slug);
      send(201, shown(zone), { ETag: '"1"' });
      return true;
    }
    const zone = list.find((one) => one.id === zoneId);
    if (!zone) {
      refuse(404, "NOT_FOUND");
      return true;
    }
    if (method === "PUT") {
      const sent = header("if-match");
      if (!sent) {
        refuse(428, "PRECONDITION_REQUIRED");
        return true;
      }
      if (sent !== "*" && sent !== `"${zone.version}"`) {
        refuse(412, "STALE_VERSION");
        return true;
      }
      if (nameTaken) {
        refuse(409, "DELIVERY_ZONE_NAME_TAKEN");
        return true;
      }
      const next: Zone = { ...request, id: zone.id, version: zone.version + 1 };
      list[list.indexOf(zone)] = next;
      zonesChanged.add(slug);
      send(200, shown(next), { ETag: `"${next.version}"` });
      return true;
    }
    if (method === "DELETE") {
      list.splice(list.indexOf(zone), 1);
      zonesChanged.add(slug);
      send(204);
      return true;
    }
    return false;
  }

  if (part === "geocode" && method === "POST") {
    // The stand-in has no map: an address on "Nowhere" is not found.
    const address = place.address as { line1?: string } | undefined;
    if (address?.line1?.includes("Nowhere")) {
      refuse(422, "ADDRESS_NOT_FOUND");
      return true;
    }
    Object.assign(place, {
      latitude: "39.8017",
      longitude: "-89.6436",
      version: place.version + 1,
    });
    return answer(place);
  }
  return false;
}

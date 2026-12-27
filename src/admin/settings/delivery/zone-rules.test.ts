import { describe, expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  checkWords,
  checkZone,
  distanceOf,
  emptyZone,
  formOf,
  metersOf,
  overlapNotes,
  pointOf,
  reachWords,
  requestOf,
  sameZone,
  startingArea,
  termsOf,
  unitFor,
  zoneProblem,
  zoomFor,
} from "./zone-rules";

const place = {
  currency: "USD",
  deliveryFee: "3.99",
  minOrderAmount: "10.00",
  deliveryMinOrderAmount: "12.00",
};
const ring = (name: string, radiusMeters: number, deliveryFee?: string) => ({
  id: name,
  name,
  kind: "RADIUS" as const,
  radiusMeters,
  ...(deliveryFee ? { deliveryFee } : {}),
});

describe("distance", () => {
  it("is in miles where roads are, and kilometres elsewhere", () => {
    expect(unitFor("US")).toBe("miles");
    expect(unitFor("GB")).toBe("miles");
    expect(unitFor("NP")).toBe("km");
    expect(unitFor(undefined)).toBe("km");
  });

  it("goes to metres and back", () => {
    expect(metersOf("2", "miles")).toBe(3219);
    expect(metersOf("2.5", "km")).toBe(2500);
    expect(distanceOf(3219, "miles")).toBe("2");
    expect(distanceOf(2500, "km")).toBe("2.5");
    expect(metersOf("", "km")).toBeUndefined();
    expect(metersOf("0", "km")).toBeUndefined();
    expect(metersOf("two", "km")).toBeUndefined();
    expect(metersOf("1.234", "km")).toBeUndefined();
  });

  it("says how far a zone reaches", () => {
    expect(reachWords(ring("A", 3219), "miles")).toBe("Up to 2 miles");
    expect(reachWords(ring("A", 1609), "miles")).toBe("Up to 1 mile");
    expect(reachWords(ring("A", 2500), "km")).toBe("Up to 2.5 km");
    expect(reachWords({ kind: "AREA" }, "km")).toBe("A drawn area");
  });
});

describe("what a zone charges", () => {
  it("uses the location’s fee and smallest delivery order where its own is empty", () => {
    expect(termsOf(ring("A", 1000), place)).toMatchObject({
      feeWords: "$3.99",
      minimumWords: "$12.00",
      ownFee: false,
      ownMinimum: false,
    });
    expect(
      termsOf({ ...ring("A", 1000, "0.00"), minOrderAmount: "25.00" }, place),
    ).toMatchObject({
      feeWords: "$0.00",
      minimumWords: "$25.00",
      ownFee: true,
      ownMinimum: true,
    });
    expect(
      termsOf({}, { currency: "USD", minOrderAmount: "10.00" }).minimumWords,
    ).toBe("$10.00");
  });

  it("says when a wider zone is cheaper than a narrower one", () => {
    expect(
      overlapNotes(
        [ring("Zone A", 3000, "3.99"), ring("Zone B", 6000, "5.99")],
        place,
      ),
    ).toEqual([]);
    expect(
      overlapNotes(
        [ring("Zone B", 6000, "2.00"), ring("Zone A", 3000, "3.99")],
        place,
      ),
    ).toEqual([
      "Zone B reaches further than Zone A and costs less, so guests inside Zone A pay Zone B’s $2.00 unless their order is below its smallest order.",
    ]);
    // An area's reach is not compared.
    expect(
      overlapNotes(
        [
          ring("Zone A", 3000, "3.99"),
          { name: "Old town", kind: "AREA", deliveryFee: "1.00" },
        ],
        place,
      ),
    ).toEqual([]);
  });
});

describe("the form", () => {
  it("reads a saved zone and writes it back", () => {
    const saved = {
      ...ring("Zone A", 3219, "3.99"),
      minOrderAmount: "15.00",
    };
    const form = formOf(saved, "miles");
    expect(form).toEqual({
      name: "Zone A",
      kind: "RADIUS",
      distance: "2",
      boundary: [],
      fee: "3.99",
      minimum: "15.00",
    });
    expect(requestOf(form, "miles")).toEqual({
      name: "Zone A",
      kind: "RADIUS",
      radiusMeters: 3219,
      deliveryFee: "3.99",
      minOrderAmount: "15.00",
    });
  });

  it("sends an area’s corners, and leaves empty amounts out", () => {
    const boundary = [
      { latitude: 39.8, longitude: -89.65 },
      { latitude: 39.81, longitude: -89.64 },
      { latitude: 39.79, longitude: -89.63 },
    ];
    expect(
      requestOf(
        { ...emptyZone, name: " Old town ", kind: "AREA", boundary },
        "km",
      ),
    ).toEqual({ name: "Old town", kind: "AREA", boundary });
    expect(
      formOf(
        {
          name: "Old town",
          kind: "AREA",
          boundary: [{ latitude: "39.8", longitude: "-89.65" }],
        },
        "km",
      ).boundary,
    ).toEqual([{ latitude: 39.8, longitude: -89.65 }]);
  });

  it("checks a zone before it is sent", () => {
    expect(checkZone(emptyZone, "miles", [])).toEqual({
      name: "Give the zone a name, such as Zone A.",
      distance: "Enter the distance in miles, such as 2 or 2.5.",
    });
    expect(
      checkZone(
        {
          ...emptyZone,
          name: "zone a",
          distance: "70",
          fee: "x",
          minimum: "1.234",
        },
        "miles",
        [ring("Zone A", 1000)],
      ),
    ).toEqual({
      name: "Another zone already has this name.",
      distance: "A zone reaches 62.14 miles at most.",
      fee: "Enter an amount, such as 3.99, or leave this empty.",
      minimum: "Enter an amount, such as 15, or leave this empty.",
    });
    expect(
      checkZone({ ...emptyZone, name: "Old town", kind: "AREA" }, "km", []),
    ).toEqual({ boundary: "An area needs at least three corners." });
    expect(
      checkZone({ ...emptyZone, name: "B", distance: "2.5" }, "km", []),
    ).toEqual({});
  });

  it("knows a zone that has not changed", () => {
    const zone = ring("Zone A", 3000, "3.99");
    expect(sameZone(zone, { ...zone })).toBe(true);
    expect(sameZone(zone, { ...zone, deliveryFee: "4.99" })).toBe(false);
    expect(sameZone(zone, { ...zone, radiusMeters: 3001 })).toBe(false);
  });
});

describe("the map", () => {
  it("knows whether a location has been placed", () => {
    expect(pointOf({ latitude: "39.8017", longitude: "-89.6436" })).toEqual({
      latitude: 39.8017,
      longitude: -89.6436,
    });
    expect(pointOf({})).toBeUndefined();
    expect(pointOf({ latitude: "x", longitude: "1" })).toBeUndefined();
  });

  it("starts a new area as six corners around the location", () => {
    const center = { latitude: 39.8017, longitude: -89.6436 };
    const corners = startingArea(center);
    expect(corners).toHaveLength(6);
    for (const corner of corners) {
      const north = (corner.latitude - center.latitude) * 111_320;
      const east =
        (corner.longitude - center.longitude) *
        111_320 *
        Math.cos((center.latitude * Math.PI) / 180);
      expect(Math.hypot(north, east)).toBeGreaterThan(1990);
      expect(Math.hypot(north, east)).toBeLessThan(2010);
    }
  });

  it("zooms out for a wider zone", () => {
    expect(zoomFor(1000)).toBe(14);
    expect(zoomFor(8000)).toBe(11);
    expect(zoomFor(100_000)).toBe(7);
    expect(zoomFor(1)).toBe(16);
  });
});

describe("answers", () => {
  it("says what a guest at an address would get", () => {
    expect(
      checkWords({
        deliverable: true,
        zone: { id: "a", name: "Zone A" },
        deliveryFee: { amount: "3.99", currency: "USD" },
        minOrderAmount: { amount: "15.00", currency: "USD" },
      }),
    ).toEqual({
      tone: "ok",
      title: "Zone A",
      text: "A guest at this address pays a $3.99 delivery fee, with a smallest order of $15.00.",
    });
    expect(
      checkWords({ deliverable: false, reason: "OUTSIDE_DELIVERY_ZONES" })
        .title,
    ).toBe("Outside every zone");
    expect(
      checkWords({ deliverable: false, reason: "DELIVERY_NOT_OFFERED" }).title,
    ).toBe("No delivery");
  });

  it("explains the refusals it knows", () => {
    const refusal = (code: string) =>
      new ApiProblem({ code }, new Response(null, { status: 409 }));
    expect(zoneProblem(refusal("DELIVERY_ZONE_NAME_TAKEN"))).toMatch(/name/);
    expect(zoneProblem(refusal("DELIVERY_ZONE_LIMIT_REACHED"))).toMatch(/20/);
    expect(zoneProblem(refusal("INVALID_DELIVERY_ZONE"))).toMatch(/cross/);
    expect(zoneProblem(refusal("OTHER"))).toBeUndefined();
  });
});

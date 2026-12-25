import { expect, test } from "vitest";
import { openLine } from "@/storefront/site/location-lines";
import {
  choiceCookie,
  chosenLocation,
  milesBetween,
  milesLabel,
  nearestFirst,
} from "./locate-rules";

const a = "00000000-0000-4000-8000-000000000009";
const b = "00000000-0000-4000-8000-000000000010";
const locations = [
  {
    id: a,
    name: "Downtown",
    coordinates: { latitude: "39.8017", longitude: "-89.6436" },
  },
  {
    id: b,
    name: "Riverside",
    coordinates: { latitude: "39.8500", longitude: "-89.6000" },
  },
  { id: "c", name: "No position" },
];

test("with one location it is chosen silently; a choice holds while the location exists", () => {
  expect(chosenLocation([locations[0]], undefined)?.name).toBe("Downtown");
  expect(chosenLocation(locations, b)?.name).toBe("Riverside");
  // A location that is gone, or anything that is not an id, falls back.
  expect(
    chosenLocation(locations, "00000000-0000-4000-8000-000000000099")?.name,
  ).toBe("Downtown");
  expect(chosenLocation(locations, "c")?.name).toBe("Downtown");
  expect(chosenLocation([], b)).toBeUndefined();
});

test("the choice is kept for the visit, or for a year when asked", () => {
  expect(choiceCookie(b, false)).toBe(`dp_location=${b}; Path=/; SameSite=Lax`);
  expect(choiceCookie(b, true)).toBe(
    `dp_location=${b}; Path=/; SameSite=Lax; Max-Age=31536000`,
  );
  expect(choiceCookie("x; Domain=evil.example", true)).toBeUndefined();
});

test("distance sorts nearest first, and works without a position", () => {
  expect(
    nearestFirst(locations, undefined).map((row) => row.location.name),
  ).toEqual(["Downtown", "Riverside", "No position"]);
  const near = nearestFirst(locations, { latitude: 39.86, longitude: -89.6 });
  expect(near.map((row) => row.location.name)).toEqual([
    "Riverside",
    "Downtown",
    "No position",
  ]);
  expect(near[0].miles).toBeLessThan(1);
  expect(near[2].miles).toBeUndefined();
  // About 69 miles to a degree of latitude.
  expect(
    milesBetween({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 }),
  ).toBeCloseTo(69.1, 0);
  expect(milesLabel(0.84)).toBe("0.8 mi");
  expect(milesLabel(12.4)).toBe("12 mi");
});

test("open and closed read in the location's own time, across a clock change", () => {
  const chicago = { timeZone: "America/Chicago" };
  // The night the clocks go forward there: 2 am does not exist.
  const now = new Date("2026-03-08T05:00:00Z"); // 11 pm on the 7th
  expect(
    openLine(
      { ...chicago, openNow: true, nextClosing: "2026-03-08T07:30:00Z" },
      now,
    )?.text,
  ).toBe("Open now · until Sunday 1:30 am");
  expect(
    openLine(
      { ...chicago, openNow: false, nextOpening: "2026-03-08T16:00:00Z" },
      new Date("2026-03-08T09:00:00Z"),
    )?.text,
  ).toBe("Closed · opens 11 am");
  // The night they go back: 1:30 am happens twice, and the later one is shown.
  expect(
    openLine(
      { ...chicago, openNow: true, nextClosing: "2026-11-01T07:30:00Z" },
      new Date("2026-11-01T05:30:00Z"),
    )?.text,
  ).toBe("Open now · until 1:30 am");
  // A paused location: closed, with nothing said about when.
  expect(openLine({ ...chicago, openNow: false }, now)?.text).toBe("Closed");
});

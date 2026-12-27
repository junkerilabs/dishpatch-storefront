import { expect, test } from "vitest";
import { askedFor, askedForLine } from "./asked-for";

// Saturday, December 26, 2026, 6 PM in Chicago.
const now = new Date("2026-12-27T00:00:00Z");
const zone = "America/Chicago";

test("an order for as soon as possible has no asked-for time", () => {
  expect(askedFor(undefined, zone, now)).toBeUndefined();
  expect(askedFor("not a time", zone, now)).toBeUndefined();
});

test("says the day in the location's own time, not the reader's", () => {
  // 7:30 PM the same evening in Chicago, though already the 27th in UTC.
  expect(askedFor("2026-12-27T01:30:00Z", zone, now)).toBe("today at 7:30 PM");
  expect(askedFor("2026-12-27T18:30:00Z", zone, now)).toBe(
    "tomorrow at 12:30 PM",
  );
  expect(askedFor("2026-12-29T00:15:00Z", zone, now)).toBe(
    "Monday, December 28 at 6:15 PM",
  );
  expect(askedFor("2026-12-27T18:30:00Z", zone, now.getTime())).toBe(
    "tomorrow at 12:30 PM",
  );
});

test("a zone the browser does not know falls back to the device's time", () => {
  expect(askedFor("2026-12-27T18:30:00Z", "Not/AZone", now)).toMatch(/ at /);
});

test("starts a line with a capital", () => {
  expect(askedForLine("2026-12-27T18:30:00Z", zone, now)).toBe(
    "Tomorrow at 12:30 PM",
  );
  expect(askedForLine(undefined, zone, now)).toBeUndefined();
});

import { describe, expect, it } from "vitest";
import {
  addressLine,
  hoursLines,
  mapHref,
  openLine,
  phoneLabel,
  socialLinks,
} from "./location-lines";

const now = new Date("2026-12-24T18:00:00Z"); // noon in Chicago
const chicago = { timeZone: "America/Chicago" };

describe("the open or closed line", () => {
  it("says until when the location is open, in its own time zone", () => {
    expect(
      openLine(
        { ...chicago, openNow: true, nextClosing: "2026-12-25T04:00:00Z" },
        now,
      ),
    ).toEqual({ open: true, text: "Open now · until 10 pm" });
  });

  it("keeps the minutes when they matter", () => {
    expect(
      openLine(
        { ...chicago, openNow: true, nextClosing: "2026-12-25T03:30:00Z" },
        now,
      )?.text,
    ).toBe("Open now · until 9:30 pm");
  });

  it("says when a closed location opens, with the day if it is not today", () => {
    expect(
      openLine(
        { ...chicago, openNow: false, nextOpening: "2026-12-24T23:00:00Z" },
        now,
      )?.text,
    ).toBe("Closed · opens 5 pm");
    expect(
      openLine(
        { ...chicago, openNow: false, nextOpening: "2026-12-26T15:00:00Z" },
        now,
      )?.text,
    ).toBe("Closed · opens Saturday 9 am");
  });

  it("says that staff paused online orders, and not that it is closed", () => {
    const paused = { ...chicago, openNow: false, paused: true };
    expect(
      openLine({ ...paused, nextOpening: "2026-12-24T19:30:00Z" }, now),
    ).toEqual({ open: false, text: "Online ordering paused · back 1:30 pm" });
    expect(openLine(paused, now)?.text).toBe("Online ordering paused");
  });

  it("says a location that never closes is open 24 hours", () => {
    // The backend's rule: open, with no closing time, does not close.
    expect(openLine({ ...chicago, openNow: true }, now)).toEqual({
      open: true,
      text: "Open 24 hours",
    });
    expect(
      openLine(
        { ...chicago, openNow: true, nextOpening: "2026-12-26T15:00:00Z" },
        now,
      )?.text,
    ).toBe("Open 24 hours");
  });

  it("says less when the backend says less", () => {
    expect(openLine({ openNow: true }, now)?.text).toBe("Open 24 hours");
    expect(openLine({ openNow: false }, now)?.text).toBe("Closed");
    expect(openLine({}, now)).toBeUndefined();
    expect(openLine(undefined, now)).toBeUndefined();
  });
});

describe("address and phone", () => {
  it("writes the street and the city", () => {
    expect(
      addressLine({
        address: { line1: "100 Main Street", city: "Springfield" },
      }),
    ).toBe("100 Main Street, Springfield");
    expect(addressLine({})).toBeUndefined();
  });

  it("links the address to a map search", () => {
    expect(
      mapHref({ address: { line1: "100 Main St", city: "Springfield" } }),
    ).toBe(
      "https://www.google.com/maps/search/?api=1&query=100%20Main%20St%2C%20Springfield",
    );
    expect(mapHref({})).toBeUndefined();
  });

  it("writes a US number the way people read it", () => {
    expect(phoneLabel("+12175550100")).toBe("(217) 555-0100");
    expect(phoneLabel("+442079460000")).toBe("+442079460000");
    expect(phoneLabel(undefined)).toBeUndefined();
  });
});

describe("the week's hours", () => {
  const open = (day: string, opensAt = "11:00:00", closesAt = "22:00:00") => ({
    day,
    opensAt,
    closesAt,
  });

  it("puts days that keep the same hours on one line", () => {
    expect(
      hoursLines([
        open("TUESDAY"),
        open("WEDNESDAY"),
        open("THURSDAY"),
        open("FRIDAY", "11:00:00", "23:30:00"),
        open("SATURDAY", "11:00:00", "23:30:00"),
        open("SUNDAY", "12:00:00", "21:00:00"),
      ]),
    ).toEqual([
      { days: "Monday", hours: "Closed" },
      { days: "Tuesday to Thursday", hours: "11 am – 10 pm" },
      { days: "Friday and Saturday", hours: "11 am – 11:30 pm" },
      { days: "Sunday", hours: "12 pm – 9 pm" },
    ]);
  });

  it("lists a day that opens twice in order", () => {
    const week = [
      "MONDAY",
      "TUESDAY",
      "WEDNESDAY",
      "THURSDAY",
      "FRIDAY",
      "SATURDAY",
      "SUNDAY",
    ];
    expect(
      hoursLines(
        week.flatMap((day) => [
          open(day, "17:00:00", "22:00:00"),
          open(day, "11:30:00", "14:00:00"),
        ]),
      ),
    ).toEqual([
      { days: "Monday to Sunday", hours: "11:30 am – 2 pm, 5 pm – 10 pm" },
    ]);
  });

  it("reads midnight as 12 am", () => {
    expect(hoursLines([open("MONDAY", "00:00:00", "12:00:00")])[0]).toEqual({
      days: "Monday",
      hours: "12 am – 12 pm",
    });
  });

  it("says nothing when the restaurant has set no hours", () => {
    expect(hoursLines(undefined)).toEqual([]);
    expect(hoursLines([])).toEqual([]);
  });
});

describe("social links", () => {
  it("keeps the pages the restaurant has set, in a fixed order", () => {
    expect(
      socialLinks({
        website: "https://example.test",
        instagram: "https://instagram.example.test/a",
      }),
    ).toEqual([
      { label: "Instagram", href: "https://instagram.example.test/a" },
      { label: "Website", href: "https://example.test" },
    ]);
  });

  it("leaves out anything that is not an HTTPS address", () => {
    expect(
      socialLinks({
        facebook: "javascript:alert(1)",
        x: "http://x.example.test/a",
        instagram: "",
      }),
    ).toEqual([]);
    expect(socialLinks(undefined)).toEqual([]);
  });
});

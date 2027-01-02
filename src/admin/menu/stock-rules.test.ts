import { describe, expect, it } from "vitest";
import {
  atLocation,
  fromGuestMenu,
  instantAt,
  nextOpeningAfter,
  soldOutRequest,
  stockWords,
} from "./stock-rules";

const daily = (opensAt: string, closesAt: string) =>
  [
    "SUNDAY",
    "MONDAY",
    "TUESDAY",
    "WEDNESDAY",
    "THURSDAY",
    "FRIDAY",
    "SATURDAY",
  ].map((day) => ({ day, opensAt, closesAt }));

describe("a clock time in a zone", () => {
  it("is the right moment in winter and in summer", () => {
    const d = (year: number, month: number, day: number) => ({
      year,
      month,
      day,
    });
    expect(
      instantAt(d(2026, 12, 27), "10:00:00", "America/Chicago").toISOString(),
    ).toBe("2026-12-27T16:00:00.000Z");
    expect(
      instantAt(d(2026, 7, 4), "10:00:00", "America/Chicago").toISOString(),
    ).toBe("2026-07-04T15:00:00.000Z");
    expect(
      instantAt(d(2026, 12, 27), "10:00", "Asia/Kathmandu").toISOString(),
    ).toBe("2026-12-27T04:15:00.000Z");
    expect(
      instantAt(d(2026, 12, 27), "09:30:00", "Australia/Sydney").toISOString(),
    ).toBe("2026-12-26T22:30:00.000Z");
  });
});

describe("sold out for today ends when the location next opens", () => {
  const chicago = {
    timeZone: "America/Chicago",
    weeklyHours: daily("10:00:00", "21:30:00"),
  };

  it("open with no closing time: the next opening on the weekly hours", () => {
    // Saturday 6 PM in Chicago. The backend sends no closing time for a
    // location that does not close within a month.
    const now = new Date("2026-12-27T00:00:00Z");
    expect(
      nextOpeningAfter(now, { ...chicago, openNow: true })?.toISOString(),
    ).toBe("2026-12-27T16:00:00.000Z");
  });

  it("open now: tomorrow's opening, in the location's own time", () => {
    // Saturday 6 PM in Chicago.
    const now = new Date("2026-12-27T00:00:00Z");
    expect(
      nextOpeningAfter(now, {
        ...chicago,
        openNow: true,
        nextClosing: "2026-12-27T03:30:00Z",
      })?.toISOString(),
    ).toBe("2026-12-27T16:00:00.000Z");
  });

  it("closed for the night: this morning's opening, not a day later", () => {
    // Sunday 1 AM in Chicago: the next opening is Sunday 10 AM.
    const now = new Date("2026-12-27T07:00:00Z");
    expect(
      nextOpeningAfter(now, { ...chicago, openNow: false })?.toISOString(),
    ).toBe("2026-12-27T16:00:00.000Z");
  });

  it("uses the backend's own next opening when the location is closed", () => {
    const now = new Date("2026-12-27T07:00:00Z");
    expect(
      nextOpeningAfter(now, {
        ...chicago,
        openNow: false,
        nextOpening: "2026-12-28T17:00:00Z",
      })?.toISOString(),
    ).toBe("2026-12-28T17:00:00.000Z");
  });

  it("does not use the viewer's zone: the same moment, two locations", () => {
    const now = new Date("2026-12-27T00:00:00Z");
    // Kathmandu: Sunday 5:45 AM, opens at 11:00 the same day.
    expect(
      nextOpeningAfter(now, {
        timeZone: "Asia/Kathmandu",
        openNow: false,
        weeklyHours: daily("11:00:00", "22:00:00"),
      })?.toISOString(),
    ).toBe("2026-12-27T05:15:00.000Z");
    // Sydney: Sunday 11 AM and open, so Monday's opening.
    expect(
      nextOpeningAfter(now, {
        timeZone: "Australia/Sydney",
        openNow: true,
        nextClosing: "2026-12-27T10:00:00Z",
        weeklyHours: daily("09:00:00", "21:00:00"),
      })?.toISOString(),
    ).toBe("2026-12-27T22:00:00.000Z");
  });

  it("stays tonight for a night that runs past midnight", () => {
    // Open 5 PM to 2 AM. At 12:30 AM Sunday it is still Saturday's night:
    // the next opening is Sunday 5 PM.
    const late = {
      timeZone: "America/Chicago",
      weeklyHours: daily("17:00:00", "02:00:00"),
    };
    const now = new Date("2026-12-27T06:30:00Z");
    expect(
      nextOpeningAfter(now, {
        ...late,
        openNow: true,
        nextClosing: "2026-12-27T08:00:00Z",
      })?.toISOString(),
    ).toBe("2026-12-27T23:00:00.000Z");
  });

  it("skips a day the location is closed, and a date closed specially", () => {
    const now = new Date("2026-12-27T00:00:00Z"); // Saturday evening
    const weekdays = chicago.weeklyHours.filter(({ day }) => day !== "SUNDAY");
    expect(
      nextOpeningAfter(now, {
        timeZone: "America/Chicago",
        openNow: false,
        weeklyHours: weekdays,
      })?.toISOString(),
    ).toBe("2026-12-28T16:00:00.000Z");
    expect(
      nextOpeningAfter(now, {
        ...chicago,
        openNow: false,
        specialHours: [
          { date: "2026-12-27" },
          { date: "2026-12-28", opensAt: "12:00:00", closesAt: "15:00:00" },
        ],
      })?.toISOString(),
    ).toBe("2026-12-28T18:00:00.000Z");
  });

  it("crosses the spring clock change", () => {
    // Saturday 7 March 2026, 6 PM in Chicago; clocks go forward that night.
    const now = new Date("2026-03-08T00:00:00Z");
    expect(
      nextOpeningAfter(now, {
        ...chicago,
        openNow: true,
        nextClosing: "2026-03-08T03:30:00Z",
      })?.toISOString(),
    ).toBe("2026-03-08T15:00:00.000Z");
  });

  it("gives nothing when the hours are not known", () => {
    const now = new Date("2026-12-27T00:00:00Z");
    expect(nextOpeningAfter(now, {})).toBeUndefined();
    expect(
      nextOpeningAfter(now, { timeZone: "America/Chicago" }),
    ).toBeUndefined();
    expect(
      nextOpeningAfter(now, {
        timeZone: "Not/AZone",
        weeklyHours: daily("10:00", "20:00"),
      }),
    ).toBeUndefined();
    expect(soldOutRequest(now, undefined)).toEqual({
      availability: "SOLD_OUT",
    });
    expect(soldOutRequest(now, { ...chicago, openNow: false })).toEqual({
      availability: "SOLD_OUT",
      soldOutUntil: "2026-12-27T16:00:00.000Z",
    });
  });
});

describe("what a location's guests get", () => {
  it("says the state in words, with the time in the location's zone", () => {
    expect(stockWords("AVAILABLE", undefined)).toBe("In stock");
    expect(stockWords(undefined, undefined)).toBe("In stock");
    expect(stockWords("HIDDEN", undefined)).toBe("Hidden");
    expect(stockWords("SOLD_OUT", undefined)).toBe("Sold out");
    expect(
      stockWords("SOLD_OUT", "2026-12-27T16:00:00Z", "America/Chicago"),
    ).toMatch(/^Sold out until Sun 10:00\sAM$/);
  });
  it("uses the location's own price and stock where it has them", () => {
    const item = { availability: "AVAILABLE" as const, price: "12.50" };
    expect(atLocation(item, undefined)).toMatchObject({
      availability: "AVAILABLE",
      price: "12.50",
      ownPrice: false,
      ownStock: false,
    });
    expect(atLocation(item, { price: "13.00" })).toMatchObject({
      availability: "AVAILABLE",
      price: "13.00",
      ownPrice: true,
      ownStock: false,
    });
    expect(
      atLocation(
        { ...item, availability: "SOLD_OUT", soldOutUntil: "x" },
        { availability: "AVAILABLE" },
      ),
    ).toMatchObject({
      availability: "AVAILABLE",
      soldOutUntil: undefined,
      ownStock: true,
    });
  });
});

describe("stock read from the guests' menu", () => {
  const guests = new Map([
    ["in", { id: "in", available: true, price: "12.50" }],
    ["out", { id: "out", available: false, price: "15.00" }],
  ]);
  it("tells in stock, sold out and hidden apart", () => {
    expect(fromGuestMenu({ id: "in", price: "12.5" }, guests)).toMatchObject({
      availability: "AVAILABLE",
      ownPrice: false,
      ownStock: false,
    });
    expect(fromGuestMenu({ id: "out", price: "14.00" }, guests)).toMatchObject({
      availability: "SOLD_OUT",
      price: "15.00",
      ownPrice: true,
      ownStock: true,
    });
    expect(fromGuestMenu({ id: "gone" }, guests).availability).toBe("HIDDEN");
  });
  it("goes by the item itself where that menu cannot tell", () => {
    expect(
      fromGuestMenu({ id: "gone", offeredFor: "CATERING" }, guests)
        .availability,
    ).toBe("AVAILABLE");
    expect(
      fromGuestMenu({ id: "in", availability: "SOLD_OUT" }, undefined)
        .availability,
    ).toBe("SOLD_OUT");
  });
});

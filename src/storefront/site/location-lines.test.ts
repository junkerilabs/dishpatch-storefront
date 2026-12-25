import { describe, expect, it } from "vitest";
import { addressLine, mapHref, openLine, phoneLabel } from "./location-lines";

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

  it("says less when the backend says less", () => {
    expect(openLine({ openNow: true }, now)?.text).toBe("Open now");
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

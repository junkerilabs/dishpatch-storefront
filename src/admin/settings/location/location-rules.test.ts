import { describe, expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  checkWeek,
  clockWords,
  comingDays,
  dateWords,
  dayAfter,
  locationProblem,
  pastMidnight,
  periodOf,
  requestFrom,
  slugFrom,
  specialIsOver,
  specialOf,
  specialProblem,
  specialWords,
  timesProblem,
  timesWords,
  tipsOf,
  todayIn,
  type Week,
  weekOf,
  windowsOf,
} from "./location-rules";

const week = (days: Partial<Week>): Week => ({ ...weekOf([]), ...days });
const chicago = "America/Chicago";

describe("the week", () => {
  it("reads the saved hours by day, in order, and writes them back", () => {
    const saved = [
      { day: "FRIDAY", opensAt: "17:00:00", closesAt: "02:00:00" },
      { day: "FRIDAY", opensAt: "11:30:00", closesAt: "14:00:00" },
      { day: "MONDAY", opensAt: "11:30:00", closesAt: "22:00:00" },
    ] as const;
    const read = weekOf([...saved]);
    expect(read.FRIDAY).toEqual([
      { opens: "11:30", closes: "14:00" },
      { opens: "17:00", closes: "02:00" },
    ]);
    expect(read.TUESDAY).toEqual([]);
    expect(windowsOf(read)).toEqual([saved[2], saved[1], saved[0]]);
  });

  it("knows hours that run past midnight", () => {
    expect(pastMidnight({ opens: "17:00", closes: "02:00" })).toBe(true);
    expect(pastMidnight({ opens: "11:00", closes: "22:00" })).toBe(false);
    // Closing at 00:00 is the end of the same day, and 00:00 to 00:00 all of it.
    expect(pastMidnight({ opens: "17:00", closes: "00:00" })).toBe(false);
    expect(timesWords({ opens: "17:00", closes: "02:00" })).toBe(
      "5:00 PM to 2:00 AM next day",
    );
    expect(timesWords({ opens: "17:00", closes: "00:00" })).toBe(
      "5:00 PM to midnight",
    );
    expect(timesWords({ opens: "00:00", closes: "00:00" })).toBe("24 hours");
    expect(clockWords("12:05:00")).toBe("12:05 PM");
  });

  it("refuses a time missing or one that opens and closes at once", () => {
    expect(timesProblem({ opens: "", closes: "22:00" })).toBe(
      "Enter opening and closing times.",
    );
    expect(timesProblem({ opens: "09:00", closes: "09:00" })).toMatch(
      /^Opening and closing times can’t match\./,
    );
    expect(timesProblem({ opens: "00:00", closes: "00:00" })).toBeUndefined();
    expect(timesProblem({ opens: "17:00", closes: "02:00" })).toBeUndefined();
  });

  it("takes two opening times on a day, and refuses ones that overlap", () => {
    expect(
      checkWeek(
        week({
          MONDAY: [
            { opens: "11:00", closes: "14:00" },
            { opens: "17:00", closes: "22:00" },
          ],
        }),
      ),
    ).toEqual({});
    expect(
      checkWeek(
        week({
          MONDAY: [
            { opens: "11:00", closes: "18:00" },
            { opens: "17:00", closes: "22:00" },
          ],
        }),
      ),
    ).toEqual({ MONDAY: "These hours overlap." });
  });

  it("refuses late hours that run into next day’s opening", () => {
    const late = { opens: "17:00", closes: "02:00" };
    expect(
      checkWeek(
        week({ SUNDAY: [late], MONDAY: [{ opens: "01:00", closes: "09:00" }] }),
      ),
    ).toEqual({ MONDAY: "These hours overlap with Sunday’s late hours." });
    expect(
      checkWeek(
        week({ SUNDAY: [late], MONDAY: [{ opens: "02:00", closes: "09:00" }] }),
      ),
    ).toEqual({});
  });
});

describe("default own clock", () => {
  it("names today by the location, not by the browser", () => {
    // 03:30 UTC on the 26th is still the 25th in Chicago.
    expect(todayIn(chicago, new Date("2026-12-26T03:30:00Z"))).toBe(
      "2026-12-25",
    );
    expect(todayIn("Asia/Kathmandu", new Date("2026-12-25T20:00:00Z"))).toBe(
      "2026-12-26",
    );
    expect(dayAfter("2026-12-31")).toBe("2027-01-01");
  });

  it("ends late hours on next day", () => {
    const period = periodOf(
      "2026-12-31",
      { opens: "17:00", closes: "02:00" },
      chicago,
    );
    expect(period?.opens.toISOString()).toBe("2026-12-31T23:00:00.000Z");
    expect(period?.closes.toISOString()).toBe("2027-01-01T08:00:00.000Z");
    // Closing at midnight is the end of the day it opened on.
    expect(
      periodOf(
        "2026-12-31",
        { opens: "17:00", closes: "00:00" },
        chicago,
      )?.closes.toISOString(),
    ).toBe("2027-01-01T06:00:00.000Z");
  });

  it("makes the night the clocks go back an hour longer", () => {
    // 1 November 2026: Chicago repeats the hour from 1 to 2 in the morning.
    const period = periodOf(
      "2026-10-31",
      { opens: "22:00", closes: "03:00" },
      chicago,
    );
    const hours =
      ((period?.closes.getTime() ?? 0) - (period?.opens.getTime() ?? 0)) /
      3_600_000;
    expect(hours).toBe(6);
  });

  it("makes the night the clocks go forward an hour shorter", () => {
    // 8 March 2026: Chicago skips from 2 to 3 in the morning.
    const period = periodOf(
      "2026-03-07",
      { opens: "22:00", closes: "03:00" },
      chicago,
    );
    const hours =
      ((period?.closes.getTime() ?? 0) - (period?.opens.getTime() ?? 0)) /
      3_600_000;
    expect(hours).toBe(4);
  });
});

describe("special days", () => {
  const closed = { date: "2026-12-25" };
  const late = {
    date: "2026-12-31",
    times: { opens: "17:00", closes: "02:00" },
  };

  it("reads a closed day and an open one", () => {
    expect(specialOf({ date: "2026-12-25", note: "Christmas" })).toEqual({
      date: "2026-12-25",
      note: "Christmas",
    });
    expect(
      specialOf({
        date: "2026-12-24",
        opensAt: "11:30:00",
        closesAt: "20:00:00",
      }),
    ).toEqual({
      date: "2026-12-24",
      times: { opens: "11:30", closes: "20:00" },
    });
    expect(specialOf({})).toBeUndefined();
  });

  it("keeps a day until it is over on default own clock", () => {
    // Still the 25th in Chicago.
    expect(
      specialIsOver(closed, chicago, new Date("2026-12-26T05:00:00Z")),
    ).toBe(false);
    expect(
      specialIsOver(closed, chicago, new Date("2026-12-26T07:00:00Z")),
    ).toBe(true);
    // A late night is still running after midnight, until it closes.
    expect(specialIsOver(late, chicago, new Date("2027-01-01T07:00:00Z"))).toBe(
      false,
    );
    expect(specialIsOver(late, chicago, new Date("2027-01-01T08:00:00Z"))).toBe(
      true,
    );
  });

  it("lists the coming days soonest first, the newest for a date", () => {
    const now = new Date("2026-12-26T18:00:00Z");
    expect(
      comingDays(
        [late, closed, { date: "2026-12-31", note: "Changed" }],
        chicago,
        now,
      ),
    ).toEqual([{ date: "2026-12-31", note: "Changed" }]);
  });

  it("says how a day differs from the usual hours", () => {
    const usual = week({
      THURSDAY: [{ opens: "11:30", closes: "22:00" }],
    });
    expect(specialWords(closed, usual)).toMatchObject({
      text: "All day",
      label: "Closed",
    });
    expect(
      specialWords(
        { date: "2026-12-24", times: { opens: "11:30", closes: "20:00" } },
        usual,
      ),
    ).toMatchObject({
      text: "Open 11:30 AM to 8:00 PM",
      label: "Shorter hours",
    });
    expect(specialWords(late, usual)).toMatchObject({
      text: "Open 5:00 PM to 2:00 AM next day",
      label: "Shorter hours",
    });
    expect(
      specialWords(
        { date: "2026-12-31", times: { opens: "11:30", closes: "00:00" } },
        usual,
      ).label,
    ).toBe("Longer hours");
    // A Friday, which is closed in this week.
    expect(specialWords({ ...late, date: "2026-12-25" }, usual).label).toBe(
      "Open",
    );
  });

  it("names a date, with the year when it is another one", () => {
    expect(dateWords("2026-12-24", "2026-12-01")).toBe("Thursday, December 24");
    expect(dateWords("2027-01-01", "2026-12-01")).toBe(
      "Friday, January 1, 2027",
    );
  });

  it("checks a new day before it is sent", () => {
    const times = { opens: "11:00", closes: "15:00" };
    expect(
      specialProblem({ date: "", closed: true, times }, "2026-12-26"),
    ).toBe("Choose a date.");
    expect(
      specialProblem({ date: "2026-12-25", closed: true, times }, "2026-12-26"),
    ).toBe("Choose a future date.");
    expect(
      specialProblem(
        { date: "2026-12-26", closed: false, times: { ...times, closes: "" } },
        "2026-12-26",
      ),
    ).toBe("Enter opening and closing times.");
    expect(
      specialProblem(
        { date: "2026-12-26", closed: false, times },
        "2026-12-26",
      ),
    ).toBeUndefined();
  });
});

describe("a change request", () => {
  it("sends back every part, also what the screen does not show", () => {
    const request = requestFrom({
      name: "Downtown",
      phone: "+12175550142",
      timeZone: chicago,
      address: {
        line1: "214 Alder Street",
        city: "Springfield",
        region: "IL",
        postalCode: "62701",
        countryCode: "US",
      },
      taxRate: "0.0825",
      restaurantFee: "0.50",
      deliveryFee: "3.99",
      minOrderAmount: "10.00",
      preparationMinutes: 20,
      lastOrderBufferMinutes: 15,
      acceptsPickup: true,
      acceptsDelivery: true,
      acceptingOrders: true,
      autoAcceptOrders: false,
      cateringInquiries: true,
      termsOfService: "Terms",
      privacyPolicy: "Privacy",
      settings: {
        sendOrderEmails: false,
        scheduledOrders: { enabled: true, daysAhead: 3 },
        paymentMethods: { online: true, cashOnPickup: true },
        tips: { enabled: true, percentages: [10, 15, 20] },
        socialLinks: { instagram: "https://instagram.example/x" },
      },
    });
    expect(request).toMatchObject({
      taxRate: "0.0825",
      restaurantFee: "0.50",
      termsOfService: "Terms",
      privacyPolicy: "Privacy",
      sendOrderEmails: false,
      scheduledOrders: { enabled: true, daysAhead: 3 },
      cateringInquiries: true,
      autoAcceptOrders: false,
      paymentMethods: {
        online: true,
        cashOnPickup: true,
        cashOnDelivery: false,
      },
      socialLinks: { instagram: "https://instagram.example/x" },
    });
    expect(request.description).toBeUndefined();
  });
});

describe("small rules", () => {
  it("reads tip percentages", () => {
    expect(tipsOf("10, 15, 20")).toEqual([10, 15, 20]);
    expect(tipsOf("20% 15 15")).toEqual([15, 20]);
    expect(tipsOf("")).toEqual([]);
    expect(tipsOf("0, 10")).toBeUndefined();
    expect(tipsOf("ten")).toBeUndefined();
    expect(tipsOf("1 2 3 4 5 6 7")).toBeUndefined();
  });

  it("makes a URL name from a name", () => {
    expect(slugFrom("Maple Avenue")).toBe("maple-avenue");
    expect(slugFrom("  Café #2 — East! ")).toBe("cafe-2-east");
  });

  it("explains the refusals it knows", () => {
    const refusal = (code: string) =>
      new ApiProblem(
        { code, title: code },
        new Response(null, { status: 409 }),
      );
    expect(locationProblem(refusal("LOCATION_SLUG_TAKEN"))).toMatch(/URL name/);
    expect(locationProblem(refusal("ADDRESS_NOT_FOUND"))).toMatch(
      /^Address not found\./,
    );
    expect(locationProblem(refusal("SOMETHING_ELSE"))).toBeUndefined();
    expect(locationProblem(new Error("offline"))).toBeUndefined();
  });
});

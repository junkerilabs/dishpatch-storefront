import { describe, expect, it } from "vitest";
import type { TimeEntryResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import {
  addDays,
  checkShift,
  daysText,
  dayText,
  emptyShift,
  endsNextDay,
  hoursText,
  type ShiftForm,
  shiftFormOf,
  timeOn,
  timeRefusal,
  totalsOf,
} from "./time-rules";

const NEW_YORK = "America/New_York";
const form = (more: Partial<ShiftForm>): ShiftForm => ({
  ...emptyShift("2026-12-30", "maya"),
  clockedIn: "09:00",
  clockedOut: "17:30",
  reason: "Forgot",
  ...more,
});
const hours = ({ clockedInAt = "", clockedOutAt = "" }) =>
  (Date.parse(clockedOutAt) - Date.parse(clockedInAt)) / 3_600_000;

describe("words", () => {
  it("writes hours, days and weeks out", () => {
    expect(hoursText(undefined)).toBe("0 min");
    expect(hoursText(425)).toBe("7 h 05 min");
    expect(addDays("2026-12-28", 6)).toBe("2027-01-03");
    expect(dayText("2026-12-28")).toBe("Mon, Dec 28");
    expect(dayText(undefined)).toBe("");
    const today = "2026-12-30";
    expect(daysText("2026-12-21", "2027-01-03", today)).toBe("Dec 21 to Jan 3");
    expect(daysText("2026-12-21", "2026-12-21", today)).toBe("Dec 21");
    expect(daysText("2025-01-01", "2025-12-31", today)).toBe(
      "Jan 1, 2025 to Dec 31, 2025",
    );
    expect(daysText(undefined, undefined, today)).toBe("");
  });

  it("names the day of a time that is on another one", () => {
    const late = "2026-12-31T07:15:00Z";
    expect(timeOn(late, "2026-12-31", NEW_YORK)).toBe("2:15 AM");
    expect(timeOn(late, "2026-12-30", NEW_YORK)).toBe("2:15 AM, Thu, Dec 31");
    expect(timeOn(undefined, "2026-12-30", NEW_YORK)).toBe("");
  });

  it("adds a person's weeks up, with overtime as the server counted it", () => {
    expect(
      totalsOf({
        weeks: [
          { workedMinutes: 2520, overtimeMinutes: 120, notCounted: 1 },
          { workedMinutes: 600, unpaidBreakMinutes: 30 },
        ],
      }),
    ).toEqual({
      worked: 3120,
      overtime: 120,
      regular: 3000,
      paidBreaks: 0,
      unpaidBreaks: 30,
      notCounted: 1,
    });
  });

  it("says why a correction was refused", () => {
    const refused = (code: string) =>
      new ApiProblem({ code }, new Response(null, { status: 409 }));
    expect(timeRefusal(refused("TIMES_OVERLAP"))).toMatch(/another shift/);
    expect(timeRefusal(refused("SOMETHING"))).not.toBe("");
    expect(timeRefusal(new Error("gone"))).toMatch(/Can’t reach the server/);
  });
});

describe("a shift's times", () => {
  it("are on the restaurant's clock", () => {
    const { times } = checkShift(
      form({
        breaks: [{ key: "a", paid: false, from: "12:00", to: "12:30" }],
      }),
      NEW_YORK,
    );
    expect(times).toEqual({
      clockedInAt: "2026-12-30T14:00:00.000Z",
      clockedOutAt: "2026-12-30T22:30:00.000Z",
      breaks: [
        {
          paid: false,
          startedAt: "2026-12-30T17:00:00.000Z",
          endedAt: "2026-12-30T17:30:00.000Z",
        },
      ],
    });
  });

  it("go on past midnight", () => {
    const night = form({
      clockedIn: "18:00",
      clockedOut: "02:15",
      breaks: [
        { key: "b", paid: true, from: "00:30", to: "00:40" },
        { key: "a", paid: false, from: "21:00", to: "21:30" },
      ],
    });
    expect(endsNextDay(night)).toBe(true);
    const { times } = checkShift(night, NEW_YORK);
    expect(times?.clockedOutAt).toBe("2026-12-31T07:15:00.000Z");
    expect(times?.breaks?.map(({ startedAt }) => startedAt)).toEqual([
      "2026-12-31T02:00:00.000Z",
      "2026-12-31T05:30:00.000Z",
    ]);
  });

  it("hold the hour that a clock change adds or takes", () => {
    const night = { clockedIn: "22:00", clockedOut: "06:00" };
    const autumn = checkShift(form({ day: "2026-10-31", ...night }), NEW_YORK);
    const spring = checkShift(form({ day: "2026-03-07", ...night }), NEW_YORK);
    expect(hours(autumn.times ?? {})).toBe(9);
    expect(hours(spring.times ?? {})).toBe(7);
  });

  const read: TimeEntryResponse = {
    userId: "maya",
    date: "2026-12-30",
    state: "FINISHED",
    clockedInAt: "2026-12-30T14:00:41Z",
    clockedOutAt: "2026-12-30T22:30:07Z",
    breaks: [
      {
        paid: false,
        startedAt: "2026-12-30T17:00:12Z",
        endedAt: "2026-12-30T17:30:55Z",
      },
    ],
  };

  it("stay as they were read where nobody changed them", () => {
    const shown = shiftFormOf(read, NEW_YORK);
    expect(shown).toMatchObject({ clockedIn: "09:00", clockedOut: "17:30" });
    const { times } = checkShift(
      { ...shown, clockedOut: "18:00", reason: "Stayed on" },
      NEW_YORK,
      read,
    );
    expect(times).toEqual({
      clockedInAt: read.clockedInAt,
      clockedOutAt: "2026-12-30T23:00:00.000Z",
      breaks: read.breaks,
    });
  });

  it("move together with the day", () => {
    const { times } = checkShift(
      { ...shiftFormOf(read, NEW_YORK), day: "2026-12-29", reason: "Day" },
      NEW_YORK,
      read,
    );
    expect(times?.clockedInAt).toBe("2026-12-29T14:00:00.000Z");
    expect(times?.breaks?.[0]?.startedAt).toBe("2026-12-29T17:00:00.000Z");
  });

  it("may miss an end only while somebody works", () => {
    const working: TimeEntryResponse = {
      ...read,
      state: "WORKING",
      clockedOutAt: undefined,
      breaks: [{ paid: true, startedAt: "2026-12-30T17:00:12Z" }],
    };
    const shown = { ...shiftFormOf(working, NEW_YORK), reason: "Late" };
    expect(checkShift(shown, NEW_YORK, working).times).toEqual({
      clockedInAt: read.clockedInAt,
      breaks: working.breaks,
    });
    const forgotten = { ...working, state: "NO_CLOCK_OUT" as const };
    expect(checkShift(shown, NEW_YORK, forgotten).errors.clockedOut).toBe(
      "Enter a clock-out time.",
    );
  });

  it("ask again for an end that is more than a day later", () => {
    const shown = shiftFormOf(
      { ...read, clockedOutAt: "2027-01-01T22:30:07Z" },
      NEW_YORK,
    );
    expect(shown.clockedOut).toBe("");
  });

  it("are refused where they can't be", () => {
    const errorsOf = (more: Partial<ShiftForm>) =>
      checkShift(form(more), NEW_YORK).errors;
    expect(errorsOf({ userId: "" }).userId).toBeTruthy();
    expect(errorsOf({ day: "" }).day).toBeTruthy();
    expect(errorsOf({ clockedIn: "", reason: "" })).toMatchObject({
      clockedIn: "Enter a clock-in time.",
      reason: "Enter a reason.",
    });
    expect(errorsOf({ reason: " " }).reason).toBe("Enter a reason.");
    const broken = (from: string, to: string) =>
      errorsOf({ breaks: [{ key: "a", paid: true, from, to }] }).breaks.a;
    expect(broken("", "12:00")).toBe("Enter a start time.");
    expect(broken("12:00", "")).toBe("Enter an end time.");
    expect(broken("12:30", "12:00")).toBe(
      "The break must end after it starts.",
    );
    expect(broken("17:00", "18:00")).toBe(
      "The break must be within the shift.",
    );
  });
});

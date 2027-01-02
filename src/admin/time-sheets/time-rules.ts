import type {
  BreakTimes,
  PersonHours,
  ShiftTimes,
  TimeEntryResponse,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatDate } from "@/lib/format";
import { problemText } from "../problems";
import { clockIn, momentOf } from "../promos/promo-rules";

// The words and checks of the time sheet. What counts as work, where a week
// begins and what is overtime are the backend's to say: this adds up nothing
// but its weeks, and turns the clock times a manager types into moments.

const DAY_MS = 24 * 60 * 60_000;

/** "38 h 05 min", or "40 min". */
export function hoursText(minutes: number | undefined) {
  const all = minutes ?? 0;
  const hours = Math.floor(all / 60);
  const rest = all % 60;
  return hours > 0
    ? `${hours} h ${String(rest).padStart(2, "0")} min`
    : `${rest} min`;
}

/** A day some days later: days have no time zone. */
export function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** "Mon, Dec 28" */
export const dayText = (day: string | undefined) =>
  formatDate(day && `${day}T00:00:00Z`, "UTC", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

/** "Dec 28" */
export const shortDay = (day: string) =>
  formatDate(`${day}T00:00:00Z`, "UTC", { month: "short", day: "numeric" });

/** "Dec 28 to Jan 3", with the years of a long or an old time sheet. */
export function daysText(
  from: string | undefined,
  to: string | undefined,
  today: string,
) {
  if (!from || !to) return "";
  const thisYear = today.slice(0, 4);
  const near =
    Math.abs(Date.parse(to) - Date.parse(today)) < 180 * DAY_MS ||
    (from.startsWith(thisYear) && to.startsWith(thisYear));
  const text = (day: string) =>
    near ? shortDay(day) : `${shortDay(day)}, ${day.slice(0, 4)}`;
  return from === to ? text(from) : `${text(from)} to ${text(to)}`;
}

export const timeText = (instant: string | undefined, timeZone: string) =>
  formatDate(instant, timeZone, { hour: "numeric", minute: "2-digit" });

/** "5:02 PM", with the day when it is another one than the shift began on. */
export function timeOn(
  instant: string | undefined,
  day: string | undefined,
  timeZone: string,
) {
  if (!instant) return "";
  const on = clockIn(new Date(instant), timeZone).date;
  const time = timeText(instant, timeZone);
  return on === day ? time : `${time}, ${dayText(on)}`;
}

/** The cash tips of some shifts, in cents first so that they add up. */
function tipsOf(entries: readonly TimeEntryResponse[]) {
  const said = entries.flatMap(({ state, cashTips }) =>
    state === "REMOVED" || cashTips === undefined ? [] : Number(cashTips),
  );
  if (said.length === 0) return undefined;
  const cents = said.reduce((all, tips) => all + Math.round(tips * 100), 0);
  return (cents / 100).toFixed(2);
}

/** All the weeks of one person, added up. */
export function totalsOf({ weeks = [] }: PersonHours) {
  const sum = (read: (week: (typeof weeks)[number]) => number | undefined) =>
    weeks.reduce((all, week) => all + (read(week) ?? 0), 0);
  const worked = sum(({ workedMinutes }) => workedMinutes);
  const overtime = sum(({ overtimeMinutes }) => overtimeMinutes);
  return {
    worked,
    overtime,
    regular: worked - overtime,
    paidBreaks: sum(({ paidBreakMinutes }) => paidBreakMinutes),
    unpaidBreaks: sum(({ unpaidBreakMinutes }) => unpaidBreakMinutes),
    notCounted: sum(({ notCounted }) => notCounted),
    /** None when they never said any. */
    cashTips: tipsOf(weeks.flatMap(({ entries = [] }) => entries)),
  };
}

export type Problem = NonNullable<TimeEntryResponse["problems"]>[number];

/** What a manager should look at, as a tag. */
export const problemTags: Record<Problem, string> = {
  NO_CLOCK_OUT: "No clock-out",
  NO_CLOCK_IN: "No clock-in",
  LONG_SHIFT: "Very long",
  UNMATCHED_PUNCH: "Doesn’t fit",
};

/** The same, with what to do about it. */
export const problemHelp: Record<Problem, string> = {
  NO_CLOCK_OUT:
    "They never clocked out. Ask when they left and fill it in: until then the shift adds no hours.",
  NO_CLOCK_IN:
    "They clocked out, and nothing says when they began. Fill it in: until then the shift adds no hours.",
  LONG_SHIFT:
    "This shift is longer than 16 hours. Check when they left. Save it unchanged if it is right.",
  UNMATCHED_PUNCH:
    "A till sent something later that doesn’t fit this shift. See what was pressed below. Save the shift once its times are right.",
};

/** A shift as the form holds it: the restaurant's own clock. */
export type ShiftForm = {
  userId: string;
  /** The day it began. Everything else is within the 24 hours after that. */
  day: string;
  clockedIn: string;
  clockedOut: string;
  breaks: { key: string; paid: boolean; from: string; to: string }[];
  cashTips: string;
  reason: string;
};

export type ShiftErrors = {
  userId?: string;
  day?: string;
  clockedIn?: string;
  clockedOut?: string;
  cashTips?: string;
  reason?: string;
  /** By the break's key. */
  breaks: Record<string, string>;
};

export const emptyShift = (day: string, userId = ""): ShiftForm => ({
  userId,
  day,
  clockedIn: "",
  clockedOut: "",
  breaks: [],
  cashTips: "",
  reason: "",
});

const keyOf = (one: BreakTimes, index: number) => `${one.startedAt}-${index}`;

export function shiftFormOf(
  entry: TimeEntryResponse,
  timeZone: string,
): ShiftForm {
  const { clockedInAt, clockedOutAt, breaks = [], date = "" } = entry;
  const time = (instant: string | undefined) =>
    instant ? clockIn(new Date(instant), timeZone).time : "";
  const tooLong =
    clockedInAt &&
    clockedOutAt &&
    Date.parse(clockedOutAt) - Date.parse(clockedInAt) >= DAY_MS;
  return {
    userId: entry.userId ?? "",
    day: date,
    clockedIn: time(clockedInAt),
    // The form can't say such a time, and it can't be right.
    clockedOut: tooLong ? "" : time(clockedOutAt),
    breaks: breaks.map((one, index) => ({
      key: keyOf(one, index),
      paid: one.paid ?? false,
      from: time(one.startedAt),
      to: time(one.endedAt),
    })),
    cashTips: entry.cashTips ?? "",
    reason: "",
  };
}

/**
 * What the form says, as the backend takes it, or what is wrong with it. A
 * time that nobody touched is sent as it was read, to the second.
 */
export function checkShift(
  form: ShiftForm,
  timeZone: string,
  before?: TimeEntryResponse,
): { times?: ShiftTimes; errors: ShiftErrors } {
  const errors: ShiftErrors = { breaks: {} };
  const shown = before && shiftFormOf(before, timeZone);
  const sameDay = shown?.day === form.day;
  const kept = (now: string, then: string | undefined, instant?: string) =>
    sameDay && now === then ? instant : undefined;

  if (!form.userId) errors.userId = "Choose who worked.";
  if (!momentOf(form.day, "12:00", timeZone)) errors.day = "Choose the day.";
  const start =
    kept(form.clockedIn, shown?.clockedIn, before?.clockedInAt) ??
    momentOf(form.day, form.clockedIn, timeZone)?.toISOString();
  if (!start) {
    errors.clockedIn = "Enter when they began.";
    if (!form.reason.trim()) errors.reason = "Say why.";
    return { errors };
  }

  /** The first time after the shift began that a clock there shows this. */
  const next = (time: string) => {
    const same = momentOf(form.day, time, timeZone);
    return (
      same && same.getTime() <= Date.parse(start)
        ? momentOf(addDays(form.day, 1), time, timeZone)
        : same
    )?.toISOString();
  };
  const end =
    kept(form.clockedOut, shown?.clockedOut, before?.clockedOutAt) ??
    (form.clockedOut ? next(form.clockedOut) : undefined);
  if (!end && before?.state !== "WORKING")
    errors.clockedOut = "Enter when they left.";

  const breaks = form.breaks.map(({ key, paid, from, to }) => {
    const index = shown?.breaks.findIndex((one) => one.key === key) ?? -1;
    const was = shown?.breaks[index];
    const read = before?.breaks?.[index];
    const startedAt =
      kept(from, was?.from, read?.startedAt) ?? (from ? next(from) : undefined);
    const endedAt =
      kept(to, was?.to, read?.endedAt) ?? (to ? next(to) : undefined);
    if (!startedAt) errors.breaks[key] = "Enter when the break began.";
    else if (!endedAt && end)
      errors.breaks[key] = "Enter when the break ended.";
    else if (endedAt && Date.parse(endedAt) < Date.parse(startedAt))
      errors.breaks[key] = "It has to end after it began.";
    else if (end && Date.parse(endedAt ?? startedAt) > Date.parse(end))
      errors.breaks[key] = "It has to be within the shift.";
    return { paid, startedAt: startedAt ?? "", endedAt };
  });
  const cashTips = form.cashTips.trim();
  // Left out they stay as they were, so nobody takes some off by emptying it.
  if (!cashTips && before?.cashTips !== undefined)
    errors.cashTips = "Enter 0 for none.";
  else if (cashTips && !/^\d{1,6}(\.\d{1,2})?$/.test(cashTips))
    errors.cashTips = "Enter an amount, such as 24.50.";
  if (!form.reason.trim()) errors.reason = "Say why.";

  const { breaks: breakErrors, ...others } = errors;
  if (
    Object.values(others).some(Boolean) ||
    Object.keys(breakErrors).length > 0
  )
    return { errors };
  return {
    errors,
    times: {
      clockedInAt: start,
      ...(end ? { clockedOutAt: end } : {}),
      ...(cashTips ? { cashTips } : {}),
      breaks: breaks
        .map(({ endedAt, ...one }) => ({
          ...one,
          ...(endedAt ? { endedAt } : {}),
        }))
        .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)),
    },
  };
}

/** Whether the end is on the day after, which the form then says. */
export const endsNextDay = ({ clockedIn, clockedOut }: ShiftForm) =>
  clockedIn !== "" && clockedOut !== "" && clockedOut <= clockedIn;

const refusals: Record<string, string> = {
  OWN_TIMES:
    "You can’t correct your own hours. Another manager or the owner can.",
  TIMES_OVERLAP: "They worked another shift at that time. Check both shifts.",
  TIMES_NOT_ACCEPTED:
    "These times can’t be right. Check their order, that none is still to come, and that the shift is at most 24 hours.",
  NOT_ON_THE_TEAM: "That person doesn’t work at this location.",
  TIME_ENTRY_REMOVED: "Somebody removed this shift.",
};

/** What to tell a manager when the backend refused a change of a shift. */
export const timeRefusal = (error: unknown) =>
  (error instanceof ApiProblem && refusals[error.code ?? ""]) ||
  problemText(error);

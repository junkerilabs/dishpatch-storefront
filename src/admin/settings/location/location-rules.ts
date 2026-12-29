import { clockIn, momentOf } from "@/admin/promos/promo-rules";
import type {
  AdminLocation,
  OpeningWindow,
  OpeningWindowRequest,
  SpecialHours,
  UpdateLocationRequest,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { platformName } from "@/lib/platform";

// The rules of a location's hours and settings, as the backend keeps them:
// a day with no hours is closed; hours that run past midnight belong to the
// day they start on; closing at 00:00 is the end of that day, and 00:00 to
// 00:00 is the whole day; a special day replaces the weekly hours that start
// on its date. Every time is the location's own clock, never the browser's.

export const days = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;
export type Day = (typeof days)[number];

export const dayName = (day: Day) => day.charAt(0) + day.slice(1).toLowerCase();

/** One opening time as the form holds it: "HH:MM", or empty while typed. */
export type Times = { opens: string; closes: string };
export type Week = Record<Day, Times[]>;

const short = (time: string | undefined) => (time ?? "").slice(0, 5);
const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const timeShape = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The saved week, each day's opening times in order. */
export function weekOf(windows: readonly OpeningWindow[] | undefined): Week {
  const week = Object.fromEntries(
    days.map((day) => [day, [] as Times[]]),
  ) as Week;
  for (const window of windows ?? []) {
    const day = days.find((one) => one === window.day);
    if (day)
      week[day].push({
        opens: short(window.opensAt),
        closes: short(window.closesAt),
      });
  }
  for (const day of days)
    week[day].sort((a, b) => a.opens.localeCompare(b.opens));
  return week;
}

/** The week as the backend takes it. */
export function windowsOf(week: Week): OpeningWindowRequest[] {
  return days.flatMap((day) =>
    week[day].map((times) => ({
      day,
      opensAt: `${times.opens}:00`,
      closesAt: `${times.closes}:00`,
    })),
  );
}

export const sameWeek = (a: Week, b: Week) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Whether an opening time runs past midnight into the next day. */
export const pastMidnight = (times: Times) =>
  timeShape.test(times.opens) &&
  timeShape.test(times.closes) &&
  times.closes !== "00:00" &&
  minutes(times.closes) <= minutes(times.opens);

/** Whether it is the whole day, 00:00 to 00:00. */
export const allDay = (times: Times) =>
  times.opens === "00:00" && times.closes === "00:00";

/** Where an opening time ends, in minutes from the start of its own day. */
function endOf(times: Times) {
  const closes = minutes(times.closes);
  return closes <= minutes(times.opens) ? closes + 1440 : closes;
}

/** Why one opening time cannot be saved, or nothing. */
export function timesProblem(times: Times): string | undefined {
  if (!timeShape.test(times.opens) || !timeShape.test(times.closes))
    return "Enter both the opening and the closing time.";
  if (times.opens === times.closes && !allDay(times))
    return "It opens and closes at the same time. For the whole day, use 12:00 AM for both.";
  return undefined;
}

/**
 * What is wrong with a week, by day: a time missing, two opening times that
 * overlap, or late hours that run into the next day's opening.
 */
export function checkWeek(week: Week): Partial<Record<Day, string>> {
  const problems: Partial<Record<Day, string>> = {};
  for (const [index, day] of days.entries()) {
    const list = week[day];
    const broken = list.map(timesProblem).find(Boolean);
    if (broken) {
      problems[day] = broken;
      continue;
    }
    const sorted = [...list].sort((a, b) => a.opens.localeCompare(b.opens));
    for (let i = 1; i < sorted.length; i++) {
      const before = sorted[i - 1];
      const after = sorted[i];
      if (before && after && minutes(after.opens) < endOf(before))
        problems[day] = "Two opening times overlap.";
    }
    // Yesterday's late hours must end before today's first opening.
    const yesterday = days[(index + 6) % 7];
    const first = sorted[0];
    if (!problems[day] && yesterday && first) {
      const spill = Math.max(
        0,
        ...week[yesterday]
          .filter((times) => !timesProblem(times))
          .map((times) => endOf(times) - 1440),
      );
      if (spill > minutes(first.opens))
        problems[day] =
          `${dayName(yesterday)}’s late hours run past this day’s opening.`;
    }
  }
  return problems;
}

/** "11:30 AM", from "11:30" or "11:30:00". */
export function clockWords(time: string | undefined) {
  const value = short(time);
  if (!timeShape.test(value)) return "";
  const hour = Number(value.slice(0, 2));
  const half = hour < 12 ? "AM" : "PM";
  return `${hour % 12 === 0 ? 12 : hour % 12}:${value.slice(3)} ${half}`;
}

/** "11:30 AM to 10:00 PM", "5:00 PM to 2:00 AM the next day", "All day". */
export function timesWords(times: Times) {
  if (allDay(times)) return "All day";
  const closes =
    times.closes === "00:00" ? "midnight" : clockWords(times.closes);
  return `${clockWords(times.opens)} to ${closes}${pastMidnight(times) ? " the next day" : ""}`;
}

/** Today's date on a location's own calendar. */
export const todayIn = (timeZone: string, now: Date) =>
  clockIn(now, timeZone).date;

/** The day after a date, as a date. */
export function dayAfter(date: string) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/**
 * The moments an opening time on a date starts and ends, in the location's
 * zone. Worked out as moments, so the nights the clocks change come out
 * right: hours through the repeated hour last an hour longer.
 */
export function periodOf(date: string, times: Times, timeZone: string) {
  const opens = momentOf(date, times.opens, timeZone);
  const nextDay = times.closes === "00:00" || pastMidnight(times);
  const closes = momentOf(
    nextDay ? dayAfter(date) : date,
    times.closes,
    timeZone,
  );
  return opens && closes ? { opens, closes } : undefined;
}

/** One special day as the screen holds it. */
export type SpecialDay = {
  date: string;
  /** Nothing when closed all day. */
  times?: Times;
  note?: string;
};

export function specialOf(day: SpecialHours): SpecialDay | undefined {
  if (!day.date) return undefined;
  return {
    date: day.date,
    ...(day.opensAt && day.closesAt
      ? { times: { opens: short(day.opensAt), closes: short(day.closesAt) } }
      : {}),
    ...(day.note ? { note: day.note } : {}),
  };
}

/**
 * Whether a special day is over: its date is before today, and any late
 * hours it had have ended.
 */
export function specialIsOver(day: SpecialDay, timeZone: string, now: Date) {
  if (day.date >= todayIn(timeZone, now)) return false;
  if (!day.times) return true;
  const period = periodOf(day.date, day.times, timeZone);
  return !period || period.closes.getTime() <= now.getTime();
}

/** The special days still to come, soonest first, one per date. */
export function comingDays(
  listed: readonly SpecialDay[],
  timeZone: string,
  now: Date,
) {
  const byDate = new Map(listed.map((day) => [day.date, day]));
  return [...byDate.values()]
    .filter((day) => !specialIsOver(day, timeZone, now))
    .sort((a, b) => a.date.localeCompare(b.date));
}

const weekdayOf = (date: string): Day =>
  days[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7] ?? "MONDAY";

/** "Thursday, December 24", with the year when it is not this one. */
export function dateWords(date: string, today: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });
}

const length = (times: Times) =>
  allDay(times) ? 1440 : endOf(times) - minutes(times.opens);

/** What a special day does, and how it differs from the usual hours. */
export function specialWords(
  day: SpecialDay,
  week: Week,
): { text: string; label: string; tone: "bad" | "warn" | "info" | "plain" } {
  if (!day.times)
    return { text: "Closed all day", label: "Closed", tone: "bad" };
  const usual = week[weekdayOf(day.date)].reduce(
    (sum, times) => sum + (timesProblem(times) ? 0 : length(times)),
    0,
  );
  const now = length(day.times);
  const text = `Open ${timesWords(day.times)}`;
  if (usual === 0) return { text, label: "Open specially", tone: "info" };
  if (now < usual) return { text, label: "Short day", tone: "warn" };
  if (now > usual) return { text, label: "Long day", tone: "info" };
  return { text, label: "Other hours", tone: "plain" };
}

export const NOTE_MAX = 200;

/** Why a special day cannot be saved, or nothing. */
export function specialProblem(
  day: { date: string; closed: boolean; times: Times },
  today: string,
): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) return "Choose the date.";
  if (day.date < today) return "That date has passed.";
  return day.closed ? undefined : timesProblem(day.times);
}

/**
 * The whole location as a change request, every part sent back as it is.
 * A save changes its own part and leaves the rest, including what this
 * screen does not show: tax, the restaurant's fee, the legal text, order
 * emails and catering inquiries.
 */
export function requestFrom(place: AdminLocation): UpdateLocationRequest {
  const settings = place.settings ?? {};
  return {
    name: place.name ?? "",
    description: place.description || undefined,
    address: {
      line1: place.address?.line1 ?? "",
      line2: place.address?.line2 || undefined,
      city: place.address?.city ?? "",
      region: place.address?.region ?? "",
      postalCode: place.address?.postalCode ?? "",
      countryCode: place.address?.countryCode ?? "",
    },
    phone: place.phone ?? "",
    email: place.email || undefined,
    timeZone: place.timeZone ?? "",
    taxRate: place.taxRate ?? "0",
    restaurantFee: place.restaurantFee ?? "0",
    deliveryFee: place.deliveryFee ?? "0",
    minOrderAmount: place.minOrderAmount ?? "0",
    pickupMinOrderAmount: place.pickupMinOrderAmount,
    deliveryMinOrderAmount: place.deliveryMinOrderAmount,
    preparationMinutes: place.preparationMinutes ?? 20,
    pickupPreparationMinutes: place.pickupPreparationMinutes,
    deliveryPreparationMinutes: place.deliveryPreparationMinutes,
    lastOrderBufferMinutes: place.lastOrderBufferMinutes ?? 0,
    acceptsPickup: place.acceptsPickup ?? false,
    acceptsDelivery: place.acceptsDelivery ?? false,
    acceptingOrders: place.acceptingOrders ?? true,
    autoAcceptOrders: place.autoAcceptOrders,
    cateringInquiries: place.cateringInquiries,
    paymentMethods: {
      online: settings.paymentMethods?.online ?? false,
      cashOnPickup: settings.paymentMethods?.cashOnPickup ?? false,
      cashOnDelivery: settings.paymentMethods?.cashOnDelivery ?? false,
    },
    tips: {
      enabled: settings.tips?.enabled ?? false,
      percentages: settings.tips?.percentages ?? [],
    },
    socialLinks: {
      website: settings.socialLinks?.website || undefined,
      facebook: settings.socialLinks?.facebook || undefined,
      instagram: settings.socialLinks?.instagram || undefined,
      x: settings.socialLinks?.x || undefined,
    },
    sendOrderEmails: settings.sendOrderEmails ?? true,
    termsOfService: place.termsOfService || undefined,
    privacyPolicy: place.privacyPolicy || undefined,
    scheduledOrders: settings.scheduledOrders,
  };
}

/** The time zones a location can be in, as this browser knows them. */
export function timeZones(current: string | undefined): string[] {
  let known: string[] = [];
  try {
    known = Intl.supportedValuesOf("timeZone");
  } catch {
    // An old browser: only the saved zone is offered.
  }
  return current && !known.includes(current) ? [current, ...known] : known;
}

export const moneyShape = /^\d{1,10}(\.\d{1,2})?$/;
export const phoneShape = /^\+[1-9]\d{6,14}$/;
export const slugShape = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
export const TIPS_MAX = 6;
/** The furthest ahead the backend lets guests order. */
export const DAYS_AHEAD_MAX = 30;

/** "10, 15, 20" as tip percentages, or nothing when it does not read. */
export function tipsOf(text: string): number[] | undefined {
  const parts = text
    .split(/[\s,]+/)
    .map((part) => part.replace(/%$/, ""))
    .filter(Boolean);
  if (parts.length > TIPS_MAX) return undefined;
  const values = parts.map(Number);
  if (
    !parts.every((part) => /^\d{1,3}$/.test(part)) ||
    values.some((value) => value < 1 || value > 100)
  )
    return undefined;
  return [...new Set(values)].sort((a, b) => a - b);
}

/** Whether guests are charged no sales tax here. A new location starts so. */
export const chargesNoTax = (place: AdminLocation) =>
  place.taxRate !== undefined && Number(place.taxRate) === 0;

/** A name as the last part of a web address: "Maple Avenue" is "maple-avenue". */
export function slugFrom(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63)
    .replace(/-+$/, "");
}

/** The backend's refusals this screen can explain better than a code. */
export function locationProblem(error: unknown): string | undefined {
  if (!(error instanceof ApiProblem)) return undefined;
  switch (error.code) {
    case "LOCATION_SLUG_TAKEN":
      return "Another of your locations, open or archived, already uses that web name. Choose another.";
    case "INVALID_TIME_ZONE":
      return "That time zone is not known. Choose one from the list.";
    case "INVALID_CURRENCY":
      return "That currency cannot be used. Use one with two decimals, such as USD.";
    case "OWNERS_ONLY":
      return "This location’s tax or legal text changed while you were here, and only an owner changes those. Reload the page and save again.";
    case "INVALID_CLOSURE":
      return "A pause must end after now and within a week.";
    case "ADDRESS_NOT_FOUND":
      return "The map did not find this address. Check the address, save it, and try again.";
    case "MAPS_NOT_CONFIGURED":
      return `Maps are not set up on this site yet. Ask ${platformName}.`;
    case "MAPS_BUDGET_EXHAUSTED":
      return "Address lookups are used up for today. Try again tomorrow.";
    case "MAPS_UNAVAILABLE":
      return "The map service could not be reached. Try again in a little while.";
    default:
      return undefined;
  }
}

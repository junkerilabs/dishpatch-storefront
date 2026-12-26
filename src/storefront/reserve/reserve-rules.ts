import { ApiProblem } from "@/api/http";
import { fieldWords } from "@/storefront/phone";

const pad = (value: number) => `${value}`.padStart(2, "0");

/** The calendar days from the first to the last, as "2026-03-14". */
export function daysBetween(
  first: string | undefined,
  last: string | undefined,
  most = 120,
): string[] {
  const parse = (text: string | undefined) => {
    const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? "");
    return parts
      ? Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]))
      : undefined;
  };
  const from = parse(first);
  const to = parse(last);
  if (from === undefined || to === undefined) return [];
  const days: string[] = [];
  // A calendar day counted in UTC has no clock change to trip over.
  for (
    let day = new Date(from);
    day.getTime() <= to && days.length < most;
    day.setUTCDate(day.getUTCDate() + 1)
  )
    days.push(
      `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`,
    );
  return days;
}

/** Today's calendar day where the restaurant is. */
export function todayIn(timeZone: string | undefined, now: Date) {
  const format = (zone?: string) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  try {
    return format(timeZone);
  } catch {
    return format();
  }
}

const calendar = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(
    new Date(`${day}T12:00:00Z`),
  );

/** "Today", "Tomorrow", then "Friday", then "Fri, Mar 20" a week on. */
export function dayLabel(day: string, today: string) {
  const all = daysBetween(today, day, 8);
  if (day === today) return "Today";
  if (all.length === 2) return "Tomorrow";
  if (all.length > 0 && all.length <= 7)
    return calendar(day, { weekday: "long" });
  return calendar(day, { weekday: "short", month: "short", day: "numeric" });
}

/** "Friday, March 20". */
export const dayInFull = (day: string) =>
  calendar(day, { weekday: "long", month: "long", day: "numeric" });

/** "7:00 pm", where the restaurant is. */
export function timeLabel(startsAt: string | undefined, timeZone?: string) {
  if (!startsAt) return "";
  const when = new Date(startsAt);
  if (Number.isNaN(when.getTime())) return "";
  const format = (zone?: string) =>
    new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: zone,
    })
      .format(when)
      .replace(/\s?(AM|PM)$/, (_, half: string) => ` ${half.toLowerCase()}`);
  try {
    return format(timeZone);
  } catch {
    return format();
  }
}

/** "Friday, March 20 at 7:00 pm", where the restaurant is. */
export function whenLabel(startsAt: string | undefined, timeZone?: string) {
  if (!startsAt) return "";
  const day = todayIn(timeZone, new Date(startsAt));
  return `${dayInFull(day)} at ${timeLabel(startsAt, timeZone)}`;
}

export const guestsLabel = (count: number | undefined) =>
  `${count ?? 0} ${count === 1 ? "guest" : "guests"}`;

export type ReserveProblem = {
  text: string;
  field?: "name" | "phone" | "email" | "note";
  /** The time went a moment ago: read the open times again. */
  timeGone?: boolean;
  botCheck?: boolean;
};

/** What a refused booking means for the guest. */
export function reserveProblem(error: unknown, phone?: string): ReserveProblem {
  const call = phone
    ? ` Please call the restaurant on ${phone}.`
    : " Please call the restaurant.";
  if (!(error instanceof ApiProblem))
    return {
      text: "We could not reach the restaurant's site. Check your connection and press Confirm again: it will not book twice.",
    };
  if (error.status === 429) {
    const minutes =
      error.retryAfter === undefined
        ? undefined
        : Math.ceil(error.retryAfter / 60);
    return {
      text:
        minutes === undefined
          ? "Too many tries from here. Please wait a little, then try again."
          : `Too many tries from here. You can try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
    };
  }
  switch (error.code) {
    case "TURNSTILE_REQUIRED":
      return {
        text: "Please complete the check below, then confirm again.",
        botCheck: true,
      };
    case "TURNSTILE_FAILED":
      return {
        text: "The check did not pass. Please do it again.",
        botCheck: true,
      };
    case "RESERVATION_TIME_UNAVAILABLE":
    case "GUEST_LIMIT_EXCEEDED":
      return {
        text: "That time was taken a moment ago. Here are the times still open: please pick another.",
        timeGone: true,
      };
    case "INVALID_RESERVATION_TIME":
      return {
        text: "That time can no longer be booked. Please pick another.",
        timeGone: true,
      };
    case "PARTY_SIZE_NOT_ACCEPTED":
      return {
        text: `A party of this size cannot be booked online.${call}`,
      };
    case "RESERVATIONS_OFF":
      return {
        text: `This location is not taking reservations online right now.${call}`,
      };
    case "RESERVATION_NOT_CANCELLABLE":
      return {
        text: `It is too late to cancel this booking online.${call}`,
      };
    default:
      break;
  }
  if (error.status === 400 || error.code === "VALIDATION_FAILED") {
    const first = error.errors.find((one) => one.field) ?? error.errors[0];
    return {
      // The server's message is a rule for programmers: say it plainly.
      text: first?.field
        ? fieldWords(first.field)
        : "Please check what you entered.",
      field: (["name", "phone", "email", "note"] as const).find(
        (name) => name === first?.field,
      ),
    };
  }
  if (error.status === 404)
    return { text: "This booking link does not open a booking." };
  return {
    text:
      error.status >= 500
        ? "Something went wrong on our side. Press Confirm again in a moment: it will not book twice."
        : "The table could not be booked. Please try again.",
  };
}

type Attempt = { request: string; key: string };
let attempt: Attempt | undefined;

/**
 * One key for one booking attempt: the same request, pressed twice or sent
 * again after a lost connection, carries the same key, so the backend books
 * once. A changed request, or a new attempt after success, gets a new key.
 */
export function bookingKeyFor(request: unknown) {
  const text = JSON.stringify(request);
  if (attempt?.request !== text)
    attempt = { request: text, key: crypto.randomUUID() };
  return attempt.key;
}
export function bookingDone() {
  attempt = undefined;
}

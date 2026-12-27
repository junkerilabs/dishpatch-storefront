import type { AnnouncementResponse } from "@/api/generated/model";

export type PageKind = "home" | "menu" | "paying" | "other";

/** Which kind of page a path is. Nothing opens over checkout or payment. */
export function pageKind(pathname: string): PageKind {
  if (pathname === "/") return "home";
  if (pathname === "/menu") return "menu";
  if (/^\/(checkout|orders\/lookup)(\/|$)/.test(pathname)) return "paying";
  return "other";
}

const showsOn = (announcement: AnnouncementResponse, page: PageKind) =>
  page !== "paying" &&
  (announcement.placement === "EVERY_PAGE" ||
    (announcement.placement === "HOME_PAGE" && page === "home") ||
    (announcement.placement === "MENU_PAGE" && page === "menu"));

/** What the guest's device remembers: when each one was last closed. */
export type Seen = {
  /** Announcement id to the day it was closed, as "2026-03-14". */
  days: Record<string, string>;
  /** Ids closed during this visit. */
  visit: string[];
};
export const nothingSeen: Seen = { days: {}, visit: [] };

const mayShow = (
  announcement: AnnouncementResponse,
  seen: Seen,
  today: string,
) => {
  const id = announcement.id ?? "";
  switch (announcement.frequency) {
    case "ONCE":
      return !(id in seen.days);
    case "ONCE_PER_DAY":
      return seen.days[id] !== today;
    case "ONCE_PER_VISIT":
      return !seen.visit.includes(id);
    // Always, and a frequency added later: every time.
    default:
      return true;
  }
};

/**
 * What shows on this page now: the pop-ups in the order to show them, one at
 * a time, and the one bar. The backend already left out what is not running
 * today, so dates and days are not worked out again here.
 */
export function toShow(
  announcements: AnnouncementResponse[],
  page: PageKind,
  seen: Seen,
  today: string,
): { popups: AnnouncementResponse[]; bar: AnnouncementResponse | undefined } {
  const live = announcements
    .filter(
      (one) =>
        one.id && one.title && showsOn(one, page) && mayShow(one, seen, today),
    )
    // The highest priority first; the backend's order breaks a tie.
    .map((one, index) => ({ one, index }))
    .sort(
      (a, b) =>
        (b.one.priority ?? 0) - (a.one.priority ?? 0) || a.index - b.index,
    )
    .map(({ one }) => one);
  return {
    popups: live.filter((one) => one.type === "OFFER" || one.type === "ALERT"),
    bar: live.find((one) => one.type === "BAR"),
  };
}

/** A button's path, only when it is a page of this same site. */
export function sitePath(path: string | undefined) {
  if (!path?.startsWith("/") || path.startsWith("//") || path.includes("\\"))
    return undefined;
  try {
    const url = new URL(path, "http://site.invalid");
    // "/.//elsewhere.example" tidies to "//elsewhere.example": another site.
    return url.origin === "http://site.invalid" &&
      !url.pathname.startsWith("//")
      ? `${url.pathname}${url.search}${url.hash}`
      : undefined;
  } catch {
    return undefined;
  }
}

const daysKey = "dishpatch.announcements";
const visitKey = "dishpatch.announcements.visit";
/** How many closed announcements a device keeps count of. */
const most = 200;

/** Reads the count from the guest's device. Anything odd reads as nothing. */
export function readSeen(): Seen {
  const read = (storage: Storage, key: string): unknown => {
    try {
      return JSON.parse(storage.getItem(key) ?? "null");
    } catch {
      return null;
    }
  };
  try {
    const days = read(localStorage, daysKey);
    const visit = read(sessionStorage, visitKey);
    return {
      days:
        days && typeof days === "object" && !Array.isArray(days)
          ? Object.fromEntries(
              Object.entries(days).filter(
                (entry): entry is [string, string] =>
                  typeof entry[1] === "string",
              ),
            )
          : {},
      visit: Array.isArray(visit)
        ? visit.filter((id): id is string => typeof id === "string")
        : [],
    };
  } catch {
    return nothingSeen;
  }
}

/** Remembers that one was closed, today and during this visit. */
export function withClosed(seen: Seen, id: string, today: string): Seen {
  const days = Object.entries({ ...seen.days, [id]: today }).slice(-most);
  const next = {
    days: Object.fromEntries(days),
    visit: [...seen.visit.filter((one) => one !== id), id].slice(-most),
  };
  try {
    localStorage.setItem(daysKey, JSON.stringify(next.days));
    sessionStorage.setItem(visitKey, JSON.stringify(next.visit));
  } catch {
    // Storage is switched off: it is remembered until the page is left.
  }
  return next;
}

/** Today's calendar day where the restaurant is. */
export function dayIn(timeZone: string | undefined, now = new Date()) {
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

import type { PublicItem } from "@/api/generated/model";
import { formatDate } from "@/lib/format";

export type Availability = "AVAILABLE" | "SOLD_OUT" | "HIDDEN";

type Window = { day?: string; opensAt?: string; closesAt?: string };
type Special = { date?: string; opensAt?: string; closesAt?: string };
export type Opening = {
  timeZone?: string;
  openNow?: boolean;
  nextOpening?: string;
  nextClosing?: string;
  weeklyHours?: Window[];
  specialHours?: Special[];
};

const days = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

/** The calendar date and clock time it is in a zone, as plain numbers. */
function wallClock(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(instant);
  const part = (type: string) =>
    Number(parts.find((one) => one.type === type)?.value ?? 0);
  return {
    year: part("year"),
    month: part("month"),
    day: part("day"),
    hour: part("hour"),
    minute: part("minute"),
    second: part("second"),
  };
}

/** The moment a clock in a zone shows this date and time. */
export function instantAt(
  date: { year: number; month: number; day: number },
  time: string,
  timeZone: string,
): Date {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const wanted = Date.UTC(date.year, date.month - 1, date.day, hour, minute);
  let guess = wanted;
  // The zone's offset at the guess moves it; twice settles a clock change.
  for (let round = 0; round < 2; round++) {
    const shown = wallClock(new Date(guess), timeZone);
    const seen = Date.UTC(
      shown.year,
      shown.month - 1,
      shown.day,
      shown.hour,
      shown.minute,
    );
    guess += wanted - seen;
  }
  return new Date(guess);
}

/**
 * When a location next opens its doors after now: the end of "sold out for
 * today". Open now, that is the opening after tonight's close; closed, it is
 * the next opening. Worked out in the location's own time zone, from its
 * weekly hours and the dates with their own hours. Nothing when its hours
 * are not known.
 */
export function nextOpeningAfter(
  now: Date,
  location: Opening,
): Date | undefined {
  const told = location.nextOpening
    ? new Date(location.nextOpening)
    : undefined;
  if (!location.openNow && told && told.getTime() > now.getTime()) return told;
  const zone = location.timeZone;
  if (!zone) return undefined;
  let today: ReturnType<typeof wallClock>;
  try {
    today = wallClock(now, zone);
  } catch {
    return undefined;
  }
  // Open now: not before the doors close. A night that runs past midnight
  // is still tonight.
  const closing = location.nextClosing
    ? new Date(location.nextClosing).getTime()
    : Number.NaN;
  const after =
    location.openNow && closing > now.getTime() ? closing : now.getTime();
  for (let ahead = 0; ahead <= 8; ahead++) {
    const noon = new Date(
      Date.UTC(today.year, today.month - 1, today.day + ahead, 12),
    );
    const date = {
      year: noon.getUTCFullYear(),
      month: noon.getUTCMonth() + 1,
      day: noon.getUTCDate(),
    };
    const iso = `${date.year}-${`${date.month}`.padStart(2, "0")}-${`${date.day}`.padStart(2, "0")}`;
    const special = (location.specialHours ?? []).filter(
      (one) => one.date === iso,
    );
    // A date with its own hours follows them; with none set, it is closed.
    const windows: { opensAt?: string }[] =
      special.length > 0
        ? special
        : (location.weeklyHours ?? []).filter(
            (one) => one.day === days[noon.getUTCDay()],
          );
    const openings = windows
      .flatMap((one) =>
        one.opensAt ? [instantAt(date, one.opensAt, zone)] : [],
      )
      .filter((opening) => opening.getTime() > after)
      .sort((a, b) => a.getTime() - b.getTime());
    if (openings[0]) return openings[0];
  }
  return undefined;
}

/** "Sat 10:00 AM", in the location's time. */
export const untilWords = (instant: string | undefined, timeZone?: string) =>
  formatDate(instant, timeZone, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/** What a guest finds: "In stock", "Sold out until Sat 10:00 AM", "Hidden". */
export function stockWords(
  availability: Availability | undefined,
  soldOutUntil: string | undefined,
  timeZone?: string,
) {
  if (availability === "HIDDEN") return "Hidden";
  if (availability !== "SOLD_OUT") return "In stock";
  const until = untilWords(soldOutUntil, timeZone);
  return until ? `Sold out until ${until}` : "Sold out";
}

type Settings = {
  availability?: Availability;
  price?: string;
  soldOutUntil?: string;
};

/** What one location's guests get for an item: its own settings, or the item's. */
export function atLocation(
  item: Settings,
  own: Settings | undefined,
): Required<Pick<Settings, "availability">> &
  Settings & { ownPrice: boolean; ownStock: boolean } {
  const ownStock = Boolean(own?.availability);
  return {
    availability:
      (ownStock ? own?.availability : item.availability) ?? "AVAILABLE",
    soldOutUntil: ownStock ? own?.soldOutUntil : item.soldOutUntil,
    price: own?.price ?? item.price,
    ownPrice: Boolean(own?.price),
    ownStock,
  };
}

/**
 * The same, read from the menu guests see at the location: one answer for the
 * whole menu. It leaves out what is hidden and what is only for catering.
 */
export function fromGuestMenu(
  item: Settings & { id?: string; offeredFor?: string },
  /** The guests' menu by item, once it is known. */
  guests: ReadonlyMap<string | undefined, PublicItem> | undefined,
): ReturnType<typeof atLocation> {
  if (!guests || item.offeredFor === "CATERING")
    return atLocation(item, undefined);
  const seen = guests.get(item.id);
  const availability = !seen
    ? "HIDDEN"
    : seen.available === false
      ? "SOLD_OUT"
      : "AVAILABLE";
  return {
    availability,
    soldOutUntil: seen?.soldOutUntil,
    price: seen?.price ?? item.price,
    ownPrice:
      Boolean(seen?.price) && Number(seen?.price) !== Number(item.price),
    ownStock: availability !== (item.availability ?? "AVAILABLE"),
  };
}

/** The request that marks an item sold out until the location next opens. */
export function soldOutRequest(now: Date, location: Opening | undefined) {
  const until = location ? nextOpeningAfter(now, location) : undefined;
  return {
    availability: "SOLD_OUT" as const,
    ...(until ? { soldOutUntil: until.toISOString() } : {}),
  };
}

import type { LocationSummary } from "@/api/generated/model";

const clock = (iso: string, timeZone: string | undefined, now: Date) => {
  const at = new Date(iso);
  const day = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  })
    .format(at)
    .replace(":00", "")
    .replace("AM", "am")
    .replace("PM", "pm");
  if (day(at) === day(now)) return time;
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
  }).format(at);
  return `${weekday} ${time}`;
};

/**
 * "Open now · until 10 pm", in the location's own time zone. Undefined when
 * the backend did not say whether the location is open. Open with no closing
 * time is the backend's way of saying the location does not close: "Open 24
 * hours". Staff can pause online orders while the doors are open, so that is
 * not called closed.
 */
export function openLine(
  location: LocationSummary | undefined,
  now: Date,
): { open: boolean; text: string } | undefined {
  if (location?.openNow === undefined) return undefined;
  if (location.openNow)
    return {
      open: true,
      text: location.nextClosing
        ? `Open now · until ${clock(location.nextClosing, location.timeZone, now)}`
        : "Open 24 hours",
    };
  if (location.paused)
    return {
      open: false,
      text: location.nextOpening
        ? `Online ordering paused · back ${clock(location.nextOpening, location.timeZone, now)}`
        : "Online ordering paused",
    };
  return {
    open: false,
    text: location.nextOpening
      ? `Closed · opens ${clock(location.nextOpening, location.timeZone, now)}`
      : "Closed",
  };
}

/** "100 Main Street, Springfield". */
export function addressLine(location: LocationSummary | undefined) {
  const { line1, city } = location?.address ?? {};
  return [line1, city].filter(Boolean).join(", ") || undefined;
}

/** Opens the address in the guest's maps app. */
export function mapHref(location: LocationSummary | undefined) {
  const { line1, city, region, postalCode } = location?.address ?? {};
  const query = [line1, city, region, postalCode].filter(Boolean).join(", ");
  return query
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
    : undefined;
}

/** "+12175550100" as "(217) 555-0100" for a US number, else as it is. */
export function phoneLabel(phone: string | undefined) {
  const us = phone?.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return us ? `(${us[1]}) ${us[2]}-${us[3]}` : phone;
}

type Window = { day?: string; opensAt?: string; closesAt?: string };
const week = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
];
const dayName = (day: string) => day.charAt(0) + day.slice(1).toLowerCase();

/** "17:30:00" as "5:30 pm", "12:00:00" as "12 pm". */
function clockTime(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  const hour = hours % 12 || 12;
  const half = hours < 12 ? "am" : "pm";
  return minutes
    ? `${hour}:${`${minutes}`.padStart(2, "0")} ${half}`
    : `${hour} ${half}`;
}

/**
 * A week of opening hours as a few lines: days that keep the same hours and
 * follow each other share one. A day with no hours is "Closed".
 */
export function hoursLines(
  weeklyHours: Window[] | undefined,
): { days: string; hours: string }[] {
  if (!weeklyHours?.length) return [];
  const perDay = week.map((day) => {
    const windows = weeklyHours
      .filter(
        (window) => window.day === day && window.opensAt && window.closesAt,
      )
      .sort((a, b) => (a.opensAt ?? "").localeCompare(b.opensAt ?? ""))
      .map(
        (window) =>
          `${clockTime(window.opensAt ?? "")} – ${clockTime(window.closesAt ?? "")}`,
      );
    return { day, hours: windows.join(", ") || "Closed" };
  });
  const runs: { first: string; last: string; count: number; hours: string }[] =
    [];
  for (const { day, hours } of perDay) {
    const run = runs.at(-1);
    if (run && run.hours === hours) {
      run.last = day;
      run.count++;
    } else runs.push({ first: day, last: day, count: 1, hours });
  }
  return runs.map(({ first, last, count, hours }) => ({
    days:
      count === 1
        ? dayName(first)
        : `${dayName(first)} ${count === 2 ? "and" : "to"} ${dayName(last)}`,
    hours,
  }));
}

type SocialName = "instagram" | "facebook" | "x" | "website";

/** The restaurant's social pages, leaving out anything that is not HTTPS. */
export function socialLinks(
  links: Partial<Record<SocialName, string>> | undefined,
): { label: string; href: string }[] {
  const labels: [SocialName, string][] = [
    ["instagram", "Instagram"],
    ["facebook", "Facebook"],
    ["x", "X"],
    ["website", "Website"],
  ];
  return labels.flatMap(([key, label]) => {
    const href = links?.[key];
    return href && /^https:\/\/[^\s/?#]/.test(href) ? [{ label, href }] : [];
  });
}

/**
 * The country a location is in, to read a phone number typed without a
 * country code. A location with no address on file borrows the country of the
 * restaurant's other locations.
 */
export function countryOf(
  site: { locations: { address?: { countryCode?: string } }[] },
  location: { address?: { countryCode?: string } } | undefined,
): string | undefined {
  return (
    location?.address?.countryCode ??
    site.locations.find((one) => one.address?.countryCode)?.address?.countryCode
  );
}

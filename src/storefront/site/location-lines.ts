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
 * the backend did not say whether the location is open.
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
        : "Open now",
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

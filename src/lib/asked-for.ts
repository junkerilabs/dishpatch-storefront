/** The calendar day of an instant in a time zone, as "2026-12-28". */
function dayIn(instant: Date, timeZone: string | undefined) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/**
 * When an order was asked for, in the location's own time: "today at 6:30
 * PM", "tomorrow at 6:30 PM", "Monday, December 28 at 6:30 PM". Undefined
 * for an order with no asked-for time, which is one for as soon as possible.
 */
export function askedFor(
  requestedTime: string | undefined,
  timeZone: string | undefined,
  now: Date | number,
): string | undefined {
  if (!requestedTime) return undefined;
  const at = new Date(requestedTime);
  if (Number.isNaN(at.getTime())) return undefined;
  const words = (zone: string | undefined) => {
    const time = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hour: "numeric",
      minute: "2-digit",
    }).format(at);
    const day = dayIn(at, zone);
    const today = new Date(now);
    if (day === dayIn(today, zone)) return `today at ${time}`;
    if (day === dayIn(new Date(today.getTime() + 24 * 3600_000), zone))
      return `tomorrow at ${time}`;
    const date = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(at);
    return `${date} at ${time}`;
  };
  try {
    return words(timeZone);
  } catch {
    // A zone this browser does not know: the device's own time.
    return words(undefined);
  }
}

/** The same, to start a line with: "Tomorrow at 6:30 PM". */
export function askedForLine(
  ...asked: Parameters<typeof askedFor>
): string | undefined {
  const words = askedFor(...asked);
  return words && words[0].toUpperCase() + words.slice(1);
}

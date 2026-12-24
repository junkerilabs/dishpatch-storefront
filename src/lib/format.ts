/**
 * An instant from the API, shown in the restaurant's own time zone. The API
 * gives the zone beside any local time, as `timeZone`.
 */
export function formatDate(
  instant: string | undefined,
  timeZone: string | undefined,
  options: Intl.DateTimeFormatOptions = {
    dateStyle: "medium",
    timeStyle: "short",
  },
) {
  if (!instant) return "";
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(
    date,
  );
}

/**
 * The words for a status or type. The API may add values, so one this build
 * does not know reads "Other".
 */
export function enumLabel<T extends string>(
  value: string | undefined,
  labels: Record<T, string>,
) {
  return (labels as Record<string, string | undefined>)[value ?? ""] ?? "Other";
}

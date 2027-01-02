import type { TimeClockSettings } from "@/api/generated/model";
import { customProblem, daysIn } from "../reports/reports-rules";
import { addDays, shortDay } from "./time-rules";

// Which days a time sheet covers. The address keeps the first and the last
// one, so a refresh or a shared link shows the same days.

export type Dates = { from: string; to: string };

export const periodNames = {
  week: "This week",
  lastWeek: "Last week",
  twoWeeks: "Last 2 weeks",
  month: "This month",
  lastMonth: "Last month",
  custom: "Custom dates",
} as const;
export type Period = keyof typeof periodNames;
type Named = Exclude<Period, "custom">;

const weekdays = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
] as const;

export type WeekStart = NonNullable<TimeClockSettings["weekStartsOn"]>;

/** The first day of the week that a day is in, as the location counts. */
export function startOfWeek(day: string, starts: WeekStart = "MONDAY") {
  const back =
    (new Date(`${day}T00:00:00Z`).getUTCDay() - weekdays.indexOf(starts) + 7) %
    7;
  return addDays(day, -back);
}

/** A whole month, so many months from the one a day is in. */
function monthOf(day: string, months: number): Dates {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7)) - 1 + months;
  const iso = (date: number) => new Date(date).toISOString().slice(0, 10);
  return {
    from: iso(Date.UTC(year, month, 1)),
    to: iso(Date.UTC(year, month + 1, 0)),
  };
}

/** The days of a named period. The last two weeks are the two that are over. */
export function datesOf(
  period: Named,
  today: string,
  starts?: WeekStart,
): Dates {
  const monday = startOfWeek(today, starts);
  switch (period) {
    case "week":
      return { from: monday, to: addDays(monday, 6) };
    case "lastWeek":
      return { from: addDays(monday, -7), to: addDays(monday, -1) };
    case "twoWeeks":
      return { from: addDays(monday, -14), to: addDays(monday, -1) };
    case "month":
      return monthOf(today, 0);
    case "lastMonth":
      return monthOf(today, -1);
  }
}

/** Which named period some days are, or none of them. */
export function periodOf(
  { from, to }: Dates,
  today: string,
  starts?: WeekStart,
): Period {
  const names = Object.keys(periodNames) as Period[];
  return (
    names.find((name) => {
      if (name === "custom") return false;
      const dates = datesOf(name, today, starts);
      return dates.from === from && dates.to === to;
    }) ?? "custom"
  );
}

/** As many days before or after: a whole month goes to the next whole one. */
export function shifted({ from, to }: Dates, by: 1 | -1): Dates {
  const month = monthOf(from, 0);
  if (month.from === from && month.to === to) return monthOf(from, by);
  const days = daysIn(from, to) * by;
  return { from: addDays(from, days), to: addDays(to, days) };
}

/** What is wrong with the days somebody typed, or nothing. */
export function datesProblem(
  from: string | undefined,
  to: string | undefined,
  today: string,
) {
  // A day of the week that goes on is fine: nobody worked on it yet.
  const known = customProblem(from, to, addDays(today, 31));
  if (known?.includes("at most") || (from && to && to >= yearAfter(from)))
    return "Choose 12 months at most.";
  return known?.startsWith("The last day cannot")
    ? "The last day is too far ahead."
    : known;
}

const yearAfter = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  return date.toISOString().slice(0, 10);
};

/**
 * What a manager should know where the days begin or end inside a week, as a
 * pay period from the 1st to the 15th does.
 */
export function cutWeeksText(
  { from, to }: Dates,
  weeks: readonly string[],
): string | undefined {
  const last = weeks.at(-1);
  if (!last) return undefined;
  const cut = [
    weeks[0] < from && weeks[0],
    addDays(last, 6) > to && last,
  ].filter((week, index, all) => week && all.indexOf(week) === index);
  if (cut.length === 0) return undefined;
  const named = cut.map((week) => shortDay(week as string)).join(" and ");
  return `Overtime is counted by whole weeks. These dates cut the ${cut.length > 1 ? "weeks" : "week"} of ${named}, and the overtime shows on the days it was worked.`;
}

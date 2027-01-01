import type { Locator, Page } from "@playwright/test";

/** A day some days from now where the restaurant is, as "2026-03-14". */
export const dayAhead = (ahead: number, timeZone = "America/Chicago") => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format();
  const day = new Date(`${today}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + ahead);
  return day.toISOString().slice(0, 10);
};

/** A day's button on the calendar, in the month it shows. */
export const dayButton = (within: Page | Locator, day: string) =>
  within.locator(
    `[data-day="${Number(day.slice(5, 7))}/${Number(day.slice(8))}/${day.slice(0, 4)}"]`,
  );

/** Taps a day on the calendar, turning to its month first. */
export async function pickDay(within: Page | Locator, day: string) {
  const month = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00Z`));
  const grid = within.getByRole("grid");
  for (let turns = 0; turns < 13; turns++) {
    if ((await grid.getAttribute("aria-label")) === month) break;
    await within.getByRole("button", { name: "Go to the Next Month" }).click();
  }
  await dayButton(within, day).click();
}

/** The day's field, which a day can be typed in instead. */
export const dayField = (within: Page | Locator) =>
  within.getByRole("textbox", { name: "Date, as month/day/year" });

/** "2026-03-14" as it is typed: "03/14/2026". */
export const asTyped = (day: string) =>
  `${day.slice(5, 7)}/${day.slice(8)}/${day.slice(0, 4)}`;

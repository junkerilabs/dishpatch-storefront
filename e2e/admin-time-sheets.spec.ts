import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const week = "/admin/time-sheets?week=2026-12-21";
const signIn = async (page: Page, role: string, path: string) => {
  await page.goto(path);
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
const hours = (page: Page, name: RegExp) =>
  page.getByRole("table", { name: "Hours by person" }).getByRole("row", {
    name,
  });

test("a manager fills in a forgotten clock-out, and the hours count", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "manager", week);
  await expect(
    page.getByRole("heading", { name: "Time sheets" }),
  ).toBeVisible();
  // Four days of 9:45 and one of 8 hours.
  await expect(hours(page, /Maya/)).toContainText("47 h 00 min");
  await expect(hours(page, /Maya/)).toContainText("7 h 00 min");
  await expect(hours(page, /Dev/)).toContainText("9 h 15 min");
  await expect(hours(page, /Dev/)).toContainText("2 shifts");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-time-sheets");

  await page.getByRole("button", { name: /^Fix Dev Shah/ }).click();
  const dialog = page.getByRole("dialog", { name: "Dev Shah" });
  await expect(dialog).toContainText("They never clocked out.");
  // 11 PM on the 23rd began at 4 PM in New York.
  await expect(dialog.getByLabel("Clocked in")).toHaveValue("16:00");
  await dialog.getByLabel("Clocked out").fill("00:30");
  await expect(dialog.getByText("On Thu, Dec 24")).toBeVisible();
  await dialog.getByRole("button", { name: "Save the times" }).click();
  await expect(dialog.getByText("Say why.")).toBeVisible();
  await dialog.getByLabel("Why?").fill("Dev told me they left at 12:30");
  await checkPage(page, "admin-time-sheets-correct");
  await dialog.getByRole("button", { name: "Save the times" }).click();
  await expect(page.getByText("The times were corrected.")).toBeVisible();
  await expect(hours(page, /Dev/)).toContainText("17 h 45 min");

  await page
    .getByRole("button", { name: "Open Dev Shah, Wed, Dec 23" })
    .click();
  const history = dialog.getByRole("region", { name: "Corrections" });
  await expect(history).toContainText("Corrected by Asha Gurung");
  await expect(history).toContainText("Before: 4:00 PM to no clock-out");
  await checkPage(page, "admin-time-sheets-history");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(problems).toEqual([]);
});

test("a shift is added and another one removed, each with a reason", async ({
  page,
}) => {
  await signIn(page, "owner", week);
  await page.getByRole("button", { name: "Add a shift" }).click();
  const add = page.getByRole("dialog", { name: "Add a shift" });
  await add.getByLabel("Who worked").selectOption({ label: "Dev Shah" });
  await add.getByLabel("Day").fill("2026-12-22");
  await add.getByLabel("Clocked in").fill("10:00");
  await add.getByLabel("Clocked out").fill("15:00");
  await add.getByLabel("Why?").fill("The till was off");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-time-sheets-add");
  await add.getByRole("button", { name: "Add the shift" }).click();
  await expect(page.getByText("The shift was added.")).toBeVisible();
  await expect(hours(page, /Dev/)).toContainText("14 h 15 min");

  await page
    .getByRole("button", { name: "Open Dev Shah, Mon, Dec 21" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Dev Shah" });
  await dialog.getByRole("button", { name: "Remove the shift" }).click();
  await dialog.getByLabel("Why is it removed?").fill("Pressed by mistake");
  await dialog.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByText("The shift was removed.")).toBeVisible();
  await expect(hours(page, /Dev/)).toContainText("5 h 00 min");
  await expect(
    page.getByRole("table", { name: "Shifts" }).getByText("Removed"),
  ).toBeVisible();
});

test("the owner chooses overtime, and a payroll file covers two weeks", async ({
  page,
}) => {
  await signIn(page, "owner", week);
  const card = page.getByRole("region", { name: "How hours are counted" });
  await card.getByRole("button", { name: "Change" }).click();
  await page.getByLabel("Overtime after this many hours").fill("45");
  await checkPage(page, "admin-time-sheets-settings");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(card).toContainText("After 45 hours in a week");
  await expect(hours(page, /Maya/)).toContainText("2 h 00 min");

  await page.getByLabel("Dates", { exact: true }).selectOption("Custom dates");
  await page.getByLabel("First day").fill("2026-12-21");
  await page.getByLabel("Last day").fill("2027-01-03");
  await checkPage(page, "admin-time-sheets-dates");
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(
    page.getByRole("columnheader", { name: "From Dec 28" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/from=2026-12-21&to=2027-01-03/);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Hours for payroll (CSV)" }).click();
  expect((await download).suggestedFilename()).toBe(
    "hours-2026-12-21-to-2027-01-03.csv",
  );

  await page.getByRole("button", { name: "Choose what goes in…" }).click();
  const window = page.getByRole("dialog", { name: "Download hours" });
  await window.getByLabel("Each person", { exact: true }).check();
  await window.getByLabel("Choose people").check();
  await window.getByLabel("Maya Rai").check();
  await window.getByLabel("Employee number").check();
  await window.getByLabel("Excel").check();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-time-sheets-download");
  const workbook = page.waitForEvent("download");
  await window.getByRole("button", { name: "Download" }).click();
  expect((await workbook).suggestedFilename()).toBe(
    "hours-2026-12-21-to-2027-01-03.xlsx",
  );
  await expect(window).toBeHidden();
});

test("the owner sees what the week cost, and pay goes into the file", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", week);
  const card = page.getByRole("region", { name: "Labor cost" });
  // 40 hours at 16.00, and 7 of overtime at 24.00.
  await expect(card.getByRole("row", { name: /Maya/ })).toContainText(
    "$808.00",
  );
  await expect(card.getByText("43.4%")).toBeVisible();
  await expect(card.getByText("The cost is too low")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-labor-cost");
  await card.getByRole("button", { name: "By day" }).click();
  await expect(card.getByRole("table", { name: /by day/ })).toContainText(
    "Mon, Dec 21",
  );
  await card.getByRole("button", { name: "By location" }).click();
  await expect(card.getByRole("row", { name: /Riverside/ })).toContainText(
    "$2,050.00",
  );
  await checkPage(page, "admin-labor-cost-locations");

  await page.getByRole("button", { name: "Choose what goes in…" }).click();
  const window = page.getByRole("dialog", { name: "Download hours" });
  await window.getByLabel("Pay (estimate)").check();
  const asked = page.waitForRequest(/time-sheet\/export/);
  await window.getByRole("button", { name: "Download" }).click();
  expect((await asked).url()).toContain("columns=PAY");
  expect(problems).toEqual([]);
});

test("a manager sees hours only", async ({ page }) => {
  await signIn(page, "manager", week);
  await expect(hours(page, /Maya/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Labor cost" })).toHaveCount(0);
  await page.getByRole("button", { name: "Choose what goes in…" }).click();
  const window = page.getByRole("dialog", { name: "Download hours" });
  await expect(window.getByLabel("Total hours")).toBeVisible();
  await expect(window.getByLabel("Pay (estimate)")).toHaveCount(0);
});

test("staff can't open the time sheets", async ({ page }) => {
  await signIn(page, "staff", week);
  await expect(page.getByRole("heading", { name: "Time sheets" })).toBeHidden();
});

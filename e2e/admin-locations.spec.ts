import { expect, type Page, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const downtown = "00000000-0000-4000-8000-000000000009";
const riverside = "00000000-0000-4000-8000-000000000010";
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
/** Today's date at the demo restaurant, which is in Chicago. */
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(
    new Date(),
  );

test("an owner sets a day's hours, with a second opening that runs past midnight", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", `/admin/settings?location=${downtown}`);
  const hours = page.getByRole("region", { name: "Business hours" });
  await expect(hours.getByLabel("Saturday opens")).toHaveValue("10:00");
  await expect(
    hours.getByRole("switch", { name: "Open on Monday" }),
  ).toHaveAttribute("aria-checked", "false");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-location-hours");
  if (boardsDir())
    await besideBoard(browser, page, "AdminSettings", "admin-settings");

  await hours.getByLabel("Saturday closes").fill("14:00");
  await hours.getByRole("button", { name: "Add hours on Saturday" }).click();
  await hours.getByLabel("Saturday second opens").fill("17:00");
  await hours.getByLabel("Saturday second closes").fill("01:30");
  await expect(hours.getByText("next day")).toBeVisible();
  // Sunday's opening must come after Saturday's late hours end.
  await hours.getByLabel("Sunday opens").fill("01:00");
  await hours.getByRole("button", { name: "Save hours" }).click();
  await expect(
    hours.getByText("These hours overlap with Saturday’s late hours."),
  ).toBeVisible();
  await hours.getByLabel("Sunday opens").fill("10:00");
  await hours.getByRole("button", { name: "Save hours" }).click();
  await expect(hours.getByText(/^Saved\./)).toBeVisible();

  await page.reload();
  await expect(hours.getByLabel("Saturday second closes")).toHaveValue("01:30");
  // Guests read the same week on the location's page.
  const guest = await page.context().newPage();
  await guest.goto("/contact");
  await expect(guest.getByText(/5 pm – 1:30 am/).first()).toBeVisible();
  await guest.close();
  expect(problems).toEqual([]);
});

test("a day closed specially shows as closed on the storefront", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "manager", `/admin/settings?location=${downtown}`);
  const days = page.getByRole("region", { name: "Special hours" });
  await expect(days.getByText("No special hours.")).toBeVisible();
  await days.getByRole("button", { name: "Add date" }).click();
  await days.getByLabel("Date").fill(today());
  await days.getByLabel("Note for guests (optional)").fill("Family day");
  await days.getByRole("button", { name: "Save" }).click();
  await expect(days.getByText("All day · Family day")).toBeVisible();
  await checkPage(page, "admin-location-special-day");

  const guest = await page.context().newPage();
  await guest.goto("/");
  await expect(guest.getByText(/Closed · opens/).first()).toBeVisible();

  await days.getByRole("button", { name: /^Remove / }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(days.getByText("No special hours.")).toBeVisible();
  await guest.reload();
  await expect(guest.getByText(/Open now/).first()).toBeVisible();
  await guest.close();
  expect(problems).toEqual([]);
});

test("a manager changes how the location takes orders, and cannot archive it", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "manager", `/admin/settings?location=${downtown}`);
  const ordering = page.getByRole("region", { name: "Ordering" });
  const auto = ordering.getByRole("switch", {
    name: "Auto-accept orders",
  });
  await expect(auto).toHaveAttribute("aria-checked", "true");
  await expect(
    ordering.getByText("New orders go to the kitchen without staff review."),
  ).toBeVisible();
  await auto.click();
  await ordering.getByLabel("Minimum order amount (USD)").fill("12.50");
  await ordering.getByLabel("Tip percentages").fill("15, 18, 22");
  // Guests choose a later time only where this is on.
  const later = ordering.getByRole("switch", {
    name: "Allow order scheduling",
  });
  await expect(later).toHaveAttribute("aria-checked", "true");
  await ordering.getByLabel("Maximum days ahead").fill("31");
  await ordering.getByRole("button", { name: "Save ordering" }).click();
  await expect(
    ordering.getByText("Enter a whole number from 1 to 30."),
  ).toBeVisible();
  await ordering.getByLabel("Maximum days ahead").fill("7");
  await checkPage(page, "admin-location-ordering");
  await ordering.getByRole("button", { name: "Save ordering" }).click();
  await expect(ordering.getByText(/^Saved\./)).toBeVisible();
  await page.reload();
  await expect(auto).toHaveAttribute("aria-checked", "false");
  await expect(ordering.getByLabel("Minimum order amount (USD)")).toHaveValue(
    "12.50",
  );
  await expect(ordering.getByLabel("Tip percentages")).toHaveValue(
    "15, 18, 22",
  );
  await expect(ordering.getByLabel("Maximum days ahead")).toHaveValue("7");
  await later.click();
  await expect(ordering.getByLabel("Maximum days ahead")).toHaveCount(0);
  await ordering.getByRole("button", { name: "Save ordering" }).click();
  await expect(ordering.getByText(/^Saved\./)).toBeVisible();
  await page.reload();
  await expect(later).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("button", { name: /^Deactivate / })).toHaveCount(
    0,
  );
  await expect(page.getByRole("link", { name: "Create location" })).toHaveCount(
    0,
  );
  expect(problems).toEqual([]);
});

test("a save on an older copy keeps what was typed, and goes through after loading the newer one", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", `/admin/settings?location=${downtown}`);
  const details = page.getByRole("region", { name: "Location details" });
  await details.getByLabel("Location name").fill("Downtown Springfield");
  // The pause, on this same page, moves the version on and loses nothing.
  const pause = page.getByRole("region", { name: "Pause orders" });
  await pause.getByRole("button", { name: "30 minutes" }).click();
  await expect(pause.getByText(/^Orders paused until/)).toBeVisible();
  await expect(details.getByLabel("Location name")).toHaveValue(
    "Downtown Springfield",
  );
  await pause.getByRole("button", { name: "Resume orders" }).click();
  await expect(pause.getByRole("button", { name: "1 hour" })).toBeVisible();

  // Someone else saves the same location in another tab.
  const other = await page.context().newPage();
  await other.goto(`/admin/settings?location=${downtown}`);
  const theirs = other.getByRole("region", { name: "Ordering" });
  await theirs.getByRole("switch", { name: "Delivery" }).click();
  await theirs.getByRole("button", { name: "Save ordering" }).click();
  await expect(theirs.getByText(/^Saved\./)).toBeVisible();
  await other.close();

  await details.getByRole("button", { name: "Save details" }).click();
  await expect(details.getByText("Someone else changed this")).toBeVisible();
  await expect(details.getByLabel("Location name")).toHaveValue(
    "Downtown Springfield",
  );
  await details.getByRole("button", { name: "Load the newer version" }).click();
  await expect(details.getByText("Someone else changed this")).toHaveCount(0);
  await details.getByRole("button", { name: "Save details" }).click();
  await expect(details.getByText(/^Saved\./)).toBeVisible();
  // Their change was not written over.
  await page.reload();
  await expect(
    page
      .getByRole("region", { name: "Ordering" })
      .getByRole("switch", { name: "Delivery" }),
  ).toHaveAttribute("aria-checked", "false");
  await expect(details.getByLabel("Location name")).toHaveValue(
    "Downtown Springfield",
  );
  expect(problems).toEqual([]);
});

test("an owner opens a location and archives another", async ({ page }) => {
  const problems = watch(page);
  await signIn(page, "owner", `/admin/settings?location=${riverside}`);
  await expect(
    page.getByText("Set business hours to start taking orders."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Create location" }).click();
  await expect(
    page.getByRole("heading", { name: "Create location" }),
  ).toBeVisible();
  // The settings page can still be in the document for a moment, hidden, with
  // fields of the same names.
  const form = page.locator("form").filter({ visible: true });
  await form.getByLabel("Location name").fill("Lakeside");
  await expect(form.getByLabel("URL name")).toHaveValue("lakeside");
  await form.getByLabel("Phone").fill("+12175550177");
  await form.getByLabel("Order number prefix").fill("LS-");
  await form.getByLabel("Street address").fill("8 Lake Drive");
  await form.getByLabel("City").fill("Springfield");
  await form.getByLabel("State").fill("IL");
  await form.getByLabel("ZIP code").fill("62701");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-location-new");
  await page.getByRole("button", { name: "Create location" }).click();
  await expect(
    page
      .getByRole("navigation", { name: "Locations" })
      .getByRole("link", { name: "Lakeside" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("region", { name: "Business hours" }),
  ).toBeVisible();
  await expect(
    page.getByText("Set business hours to start taking orders."),
  ).toBeVisible();

  await page
    .getByRole("navigation", { name: "Locations" })
    .getByRole("link", { name: "Riverside" })
    .click();
  await page.getByRole("button", { name: "Deactivate Riverside" }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText("Guests can’t see it or order from it."),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Deactivate location" }).click();
  await expect(
    page
      .getByRole("navigation", { name: "Locations" })
      .getByRole("link", { name: "Riverside" }),
  ).toHaveCount(0);
  expect(problems).toEqual([]);
});

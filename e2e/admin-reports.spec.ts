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

test("an owner reads how the last 30 days went at one location", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", `/admin/reports?location=${downtown}`);
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
  await expect(page.getByText(/ to .* · Downtown$/)).toBeVisible();
  const totals = page.getByLabel("Totals");
  await expect(totals.getByText("$2,890.75")).toBeVisible();
  await expect(totals.getByText("$208.73")).toBeVisible();
  // 2,890.75 against 2,610.20, and 131 orders against 120.
  await expect(totals).toContainText("11% up");
  await expect(totals).toContainText("9% up");
  await expect(totals).toContainText("$0.32 up");
  // 70 of 131 orders against 58 of 120.
  await expect(totals).toContainText("53%");
  await expect(totals).toContainText("5 pts up");
  await expect(totals.getByText("vs the 30 days before").first()).toBeVisible();

  // The chart can be read as a table, with a day's pickup and delivery added.
  const perDay = page.getByRole("region", { name: "Food and drink per day" });
  await perDay.getByRole("button", { name: "View as table" }).click();
  const days = perDay.getByRole("table", { name: "Food and drink per day" });
  await expect(days.getByRole("row")).toHaveCount(31);
  await expect(days.getByRole("row").last()).toContainText("21");
  await expect(days.getByRole("row").last()).toContainText("$420.20");
  await perDay.getByRole("button", { name: "View as chart" }).click();

  const hours = page.getByRole("region", { name: "When orders come in" });
  await expect(hours.getByTitle("Sun 6 pm: about 10 orders")).toBeVisible();

  const best = page.getByRole("region", { name: "Best sellers" });
  await expect(best.getByRole("rowheader").first()).toHaveText("Chicken momo");
  await best.getByRole("button", { name: "By sales" }).click();
  await expect(best.getByRole("rowheader").first()).toHaveText(
    "Dal bhat thali",
  );
  await expect(best.getByText("41%")).toBeVisible();

  const how = page.getByRole("region", { name: "How guests order" });
  await expect(
    how.getByRole("img", { name: /Pickup 67 percent of orders/ }),
  ).toBeVisible();
  await expect(how).toContainText("Orders with a promo code");
  const channels = page.getByRole("region", { name: "Sales by channel" });
  await expect(channels.getByRole("rowheader")).toHaveText([
    "Website",
    "Till",
    "DoorDash",
  ]);
  const ways = page.getByRole("region", { name: "Ways to pay" });
  await expect(ways).toContainText("Cash at pickup");
  await expect(ways).toContainText("Cash at the till");
  await expect(ways).not.toContainText("Other");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-reports");
  if (boardsDir())
    await besideBoard(browser, page, "AdminReports", "admin-reports");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(
    /^report-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/,
  );
  expect(problems).toEqual([]);
});

test("the period is chosen, and a custom one is at most 366 days", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", "/admin/reports");
  // All locations: two currencies, each on its own.
  await expect(
    page.getByRole("region", { name: "Report in USD" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Report in CAD" }).getByText("CA$95.00"),
  ).toBeVisible();

  await page.getByRole("button", { name: "90 days" }).click();
  await expect(page).toHaveURL(/period=90/);
  await expect(page.getByText("vs the 90 days before").first()).toBeVisible();

  await page.getByRole("button", { name: "Custom" }).click();
  await expect(page).toHaveURL(/period=custom/);
  await expect(
    page.getByText("A period can be at most 366 days."),
  ).toBeVisible();
  await page.getByLabel("First day").fill("2024-01-01");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(
    page.getByRole("region", { name: "Custom period" }).getByRole("alert"),
  ).toContainText(/A period can be at most 366 days\. This one is/);
  await page.getByLabel("First day").fill("2026-12-01");
  await page.getByLabel("Last day").fill("2026-12-07");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/from=2026-12-01&to=2026-12-07/);
  await expect(page.getByText(/^December 1 to December 7/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  expect(problems).toEqual([]);
});

test("a location with no orders says so", async ({ page }) => {
  await signIn(page, "owner", `/admin/reports?location=${riverside}`);
  await expect(page.getByText("No orders in this period")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeDisabled();
});

test("a manager sees reports, and staff do not", async ({ page, browser }) => {
  await signIn(page, "manager", `/admin/reports?location=${downtown}`);
  await expect(page.getByLabel("Totals").getByText("$2,890.75")).toBeVisible();

  const theirs = await browser.newContext();
  const staff = await theirs.newPage();
  await signIn(staff, "staff", "/admin/reports");
  await expect(staff.getByRole("heading", { name: "Reports" })).toHaveCount(0);
  await expect(staff.getByLabel("Totals")).toHaveCount(0);
  await theirs.close();
});

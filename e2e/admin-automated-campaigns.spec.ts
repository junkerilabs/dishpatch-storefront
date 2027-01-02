import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const signIn = async (page: Page, role: string, path: string) => {
  await page.goto(path);
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};
// On a phone a row of the table is a card.
const row = (page: Page, name: string) =>
  page
    .getByRole("region", { name: "Automated campaigns" })
    .getByRole("row")
    .filter({ hasText: name });
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("the owner sees each campaign with its offer and results, and switches one off", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", "/admin/promos");
  await expect(page.getByText("412 email subscribers")).toBeVisible();
  const missed = row(page, "We miss you");
  await expect(missed).toContainText("15% off orders of $20 or more");
  await expect(missed).toContainText("$3,204.50");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-automated-campaigns");

  const on = missed.getByRole("switch");
  await expect(on).toBeChecked();
  await on.click();
  await expect(missed.getByRole("switch")).not.toBeChecked();
  await expect(page.getByText("We miss you is off.")).toBeAttached();
  expect(problems).toEqual([]);
});

test("switching on the birthday campaign asks for the item, shows the email and sends a test", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", "/admin/promos");
  await row(page, "Birthday").getByRole("switch").click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Birthday" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Choose an item.")).toBeVisible();
  await page
    .getByLabel("Item", { exact: true })
    .selectOption({ label: "Chicken momo" });
  const subject = page.getByLabel("Subject");
  await subject.fill("Happy birthday from all of us");
  await expect(
    page
      .frameLocator('iframe[title="Preview of Birthday"]')
      .getByRole("heading", { name: "Happy birthday from all of us" }),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-automated-campaign");

  await page.getByRole("button", { name: "Send me a test" }).click();
  await expect(
    page.getByText("Test sent to owner@demo.example."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved. Campaign is on.")).toBeVisible();
  await page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: "Automated campaigns" })
    .click();
  await expect(row(page, "Birthday")).toContainText("Free Chicken momo");
  // The preview may not run scripts, not even the ones this test brings.
  expect(
    problems.filter((one) => !one.startsWith("Blocked script execution")),
  ).toEqual([]);
});

test("a manager does not see automated campaigns", async ({ page }) => {
  await signIn(page, "manager", "/admin/promos");
  await expect(
    page.getByRole("heading", { name: "Automated campaigns" }),
  ).toBeHidden();
});

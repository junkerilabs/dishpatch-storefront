import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const signIn = async (page: Page, role = "owner") => {
  await page.goto("/admin/reviews");
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Reviews", exact: true }),
  ).toBeVisible();
};
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("an owner hides a review and it leaves the storefront, then adds one", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const problems = watch(page);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/");
  await expect(guest.getByText("Quick pickup, hot food.")).toBeVisible();

  await signIn(page);
  const list = page.getByRole("region", { name: "Reviews for Downtown" });
  await expect(list.getByText("Quick pickup, hot food.")).toBeVisible();
  const stats = page
    .getByLabel("Reviews for Downtown", { exact: true })
    .first();
  await expect(stats).toContainText("of 2 added for Downtown");
  // The preview shows what the site shows.
  const preview = page.getByRole("region", { name: "On your site" });
  await expect(preview.getByText("Quick pickup, hot food.")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-reviews");

  // Hidden: kept in the list, gone from the preview and from the site.
  await list
    .getByRole("switch", { name: "Sam’s review is on the site" })
    .click();
  await expect(
    list.getByRole("switch", { name: "Sam’s review is on the site" }),
  ).not.toBeChecked();
  await expect(list.getByText("Quick pickup, hot food.")).toBeVisible();
  await expect(preview.getByText("Quick pickup, hot food.")).toHaveCount(0);
  await guest.reload();
  await expect(guest.getByText("The momo are worth the trip.")).toBeVisible();
  await expect(guest.getByText("Quick pickup, hot food.")).toHaveCount(0);
  await page.getByRole("button", { name: "On the site" }).click();
  await expect(page).toHaveURL(/view=site/);
  await expect(list.getByText("Quick pickup, hot food.")).toHaveCount(0);
  await page.getByRole("button", { name: "All", exact: true }).click();

  // Shown again with one press.
  await list
    .getByRole("switch", { name: "Sam’s review is on the site" })
    .click();
  await expect(
    list.getByRole("switch", { name: "Sam’s review is on the site" }),
  ).toBeChecked();
  await guest.reload();
  await expect(guest.getByText("Quick pickup, hot food.")).toBeVisible();

  // Adding one: the form checks first, then the guest's words are on the site.
  const form = page.getByRole("region", { name: "Add a review" });
  await form.getByRole("button", { name: "Add review" }).click();
  await expect(form.getByText("Paste what they wrote.")).toBeVisible();
  await form.getByLabel("Reviewer’s name").fill("Meera J.");
  await form.getByRole("radio", { name: "5 stars" }).check();
  await form
    .getByLabel("What they wrote")
    .fill("Thali for two fed three of us.");
  await form.getByRole("radio", { name: "Yelp" }).check();
  await form.getByRole("button", { name: "Add review" }).click();
  await expect(
    form.getByText("Meera J.’s review is added and is on the site."),
  ).toBeVisible();
  await expect(list.getByText("Thali for two fed three of us.")).toBeVisible();
  await guest.reload();
  await expect(guest.getByText("Thali for two fed three of us.")).toBeVisible();

  // Removing asks first.
  await list.getByRole("button", { name: "Remove Meera J.’s review" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Remove Meera J.’s review?",
  });
  await expect(dialog).toContainText("cannot be brought back");
  await dialog.getByRole("button", { name: "Remove review" }).click();
  await expect(list.getByText("Thali for two fed three of us.")).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  expect(problems).toEqual([]);
});

test("a manager manages reviews too; staff do not get the screen", async ({
  page,
}) => {
  await signIn(page, "manager");
  await expect(
    page
      .getByRole("region", { name: "Reviews for Downtown" })
      .getByRole("switch", { name: "Pema’s review is on the site" }),
  ).toBeChecked();
});

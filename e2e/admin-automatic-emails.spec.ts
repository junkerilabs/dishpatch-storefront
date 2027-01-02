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
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("the owner sees each email with its offer and results, and switches one off", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", "/admin/automatic-emails");
  await expect(
    page.getByText("412 guests want your offers by email"),
  ).toBeVisible();
  const missed = page.getByRole("region", { name: "We miss you" });
  await expect(missed).toContainText("15% off on orders of $20.00 or more");
  await expect(missed).toContainText("$3,204.50");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-automatic-emails");

  const on = missed.getByRole("switch");
  await expect(on).toBeChecked();
  await on.click();
  await expect(missed.getByRole("switch")).not.toBeChecked();
  await expect(
    page.getByText("Codes that guests have keep working."),
  ).toBeAttached();
  expect(problems).toEqual([]);
});

test("switching on the birthday treat asks for the dish, shows the email and sends a test", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner", "/admin/automatic-emails");
  await page
    .getByRole("region", { name: "Birthday treat" })
    .getByRole("switch")
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Birthday treat" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Choose the dish.")).toBeVisible();
  await page
    .getByLabel("Dish that is free")
    .selectOption({ label: "Chicken momo" });
  const subject = page.getByLabel("Subject");
  await subject.fill("Happy birthday from all of us");
  await expect(
    page
      .frameLocator('iframe[title="Preview of Birthday treat"]')
      .getByRole("heading", { name: "Happy birthday from all of us" }),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-automatic-email");

  await page.getByRole("button", { name: "Send me a test" }).click();
  await expect(
    page.getByText(
      "Sent to owner@demo.example. The code in it is only an example.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByText("Saved. The email is on and goes out from now on."),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: "Automatic emails" })
    .click();
  await expect(
    page.getByRole("region", { name: "Birthday treat" }),
  ).toContainText("A free Chicken momo");
  expect(problems).toEqual([]);
});

test("a manager is told that these emails are the owner's", async ({
  page,
}) => {
  await signIn(page, "manager", "/admin/automatic-emails");
  await expect(
    page.getByRole("heading", { name: "Automatic emails" }),
  ).toBeHidden();
});

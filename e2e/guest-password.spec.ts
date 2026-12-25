import { expect, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

test("a guest who forgot their password asks for a link and chooses a new one", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Forgot your password?" }),
  ).toBeVisible();
  await checkPage(page, "guest-forgot");
  if (boardsDir())
    await besideBoard(browser, page, "ThemeHimalForgot", "forgot");

  // The same answer whether or not the address has an account.
  await page
    .getByRole("form", { name: "Forgot your password?" })
    .getByLabel("Email")
    .fill("nobody@example.test");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Check your email" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "If an account exists for nobody@example.test, a reset link is on its way.",
  );
  await page.getByRole("button", { name: "Send it again" }).click();
  await expect(
    page.getByRole("button", { name: "Send it again" }),
  ).toBeEnabled();

  // The link from the email. Its token leaves the address at once.
  await page.goto("/reset-password?token=good-token");
  await expect(
    page.getByRole("heading", { level: 1, name: "Choose a new password" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/reset-password$/);
  await checkPage(page, "guest-reset");
  await page
    .getByLabel("New password", { exact: true })
    .fill("a new password 1");
  await page.getByLabel("Type it again").fill("not the same");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(
    page.getByText("The two passwords are not the same."),
  ).toBeVisible();
  await page.getByLabel("Type it again").fill("a new password 1");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Password changed" }),
  ).toBeVisible();
  await page
    .locator("#main")
    .getByRole("link", { name: "Sign in", exact: true })
    .click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(problems).toEqual([]);
});

test("an old or used link says so and offers a new one", async ({ page }) => {
  await page.goto("/reset-password?token=used");
  await page
    .getByLabel("New password", { exact: true })
    .fill("a new password 1");
  await page.getByLabel("Type it again").fill("a new password 1");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "This link no longer works" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Send a new link" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);

  // No token at all is the same page.
  await page.goto("/reset-password");
  await expect(
    page.getByRole("heading", { level: 1, name: "This link no longer works" }),
  ).toBeVisible();
});

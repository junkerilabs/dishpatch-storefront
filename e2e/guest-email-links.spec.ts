import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

const referrer = (page: Page) =>
  page.evaluate(
    () =>
      document.querySelector<HTMLMetaElement>('meta[name="referrer"]')?.content,
  );

test("the link in a confirmation email confirms the address", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/verify-email?token=good-token");
  await expect(
    page.getByRole("heading", { level: 1, name: "Your email is confirmed" }),
  ).toBeVisible();
  // The token leaves the address at once, and goes to no other site.
  await expect(page).toHaveURL(/\/verify-email$/);
  expect(await referrer(page)).toBe("no-referrer");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  await checkPage(page, "guest-email-confirmed");
  await page.getByRole("link", { name: "Sign in", exact: true }).last().click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(problems).toEqual([]);
});

test("an old confirmation link says so, and a new one is sent after signing in", async ({
  page,
  request,
}) => {
  await request.post(`${mock}/test/unverified`);
  await page.goto("/verify-email?token=used");
  await expect(
    page.getByRole("heading", { level: 1, name: "This link no longer works" }),
  ).toBeVisible();
  await checkPage(page, "guest-email-old-link");
  await page.getByRole("link", { name: "Sign in to send a new link" }).click();
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill("customer@demo.example");
  await form.getByLabel("Password", { exact: true }).fill("right");
  await form.getByRole("button", { name: "Sign in" }).click();

  // Back on the page, signed in.
  await expect(page).toHaveURL(/\/verify-email$/);
  await page.getByRole("button", { name: "Send a new link" }).click();
  await expect(page.getByText(/A new link is on its way to/)).toBeVisible();
  const sent = await request.get(`${mock}/test/verifications-sent`);
  expect(await sent.json()).toEqual({ sent: 1 });
});

test("too many tries asks the guest to wait", async ({ page }) => {
  await page.goto("/verify-email?token=busy");
  await expect(
    page.locator("main [role=alert], section [role=alert]").first(),
  ).toContainText("Please wait 2 minutes");
});

test("the link for a changed sign-in email confirms the new address", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/confirm-email?token=good-token");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Your sign-in email is changed",
    }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/confirm-email$/);
  expect(await referrer(page)).toBe("no-referrer");
  await checkPage(page, "guest-email-changed");
  expect(problems).toEqual([]);

  await page.goto("/confirm-email?token=used");
  await expect(
    page.locator("main [role=alert], section [role=alert]").first(),
  ).toContainText("Your sign-in email has not changed.");
  await expect(
    page.getByRole("link", { name: "Go to your account" }),
  ).toBeVisible();
});

test("an invited member of staff chooses a password and reaches the admin sign-in", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/accept-invite?token=good-token");
  await expect(
    page.getByRole("heading", { name: "Join Namche Kitchen" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/accept-invite$/);
  expect(await referrer(page)).toBe("no-referrer");
  await checkPage(page, "staff-invitation");
  await page.getByLabel("New password", { exact: true }).fill("a new long one");
  await page.getByLabel("New password again").fill("a new long one");
  await page
    .getByRole("button", { name: "Save password and continue" })
    .click();
  await expect(
    page.getByRole("heading", { name: "You are all set" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Sign in to the admin" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to Namche Kitchen" }),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test("a used invitation says so", async ({ page }) => {
  await page.goto("/accept-invite?token=used");
  await page.getByLabel("New password", { exact: true }).fill("a new long one");
  await page.getByLabel("New password again").fill("a new long one");
  await page
    .getByRole("button", { name: "Save password and continue" })
    .click();
  await expect(
    page.getByRole("heading", { name: "This invitation no longer works" }),
  ).toBeVisible();
});

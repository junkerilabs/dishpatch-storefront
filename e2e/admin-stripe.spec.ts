import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});

const riverside = "00000000-0000-4000-8000-000000000010";
// The one address Stripe sends every owner back to, as the test build has it.
const shared = "http://pay.localhost:3100";
const signIn = async (page: Page, role: string, path: string) => {
  await page.goto(path);
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};
/** Stripe's own pages are not visited: a stand-in page answers for them. */
const standInForStripe = (page: Page) =>
  page.route(/^https:\/\/(accounts|connect)\.stripe\.com\//, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Stripe</title><h1>Stripe stand-in page</h1>",
    }),
  );
const stripePage = (page: Page) =>
  expect(
    page.getByRole("heading", { name: "Stripe stand-in page" }),
  ).toBeVisible();

test("an owner sets a location up with Stripe and comes back to their own site", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  await standInForStripe(page);
  await signIn(page, "owner", `/admin/payments?location=${riverside}`);
  await expect(page.getByText("Card payments are not set up")).toBeVisible();
  await checkPage(page, "admin-stripe-start");
  await page.getByRole("button", { name: "Set up with Stripe" }).click();
  await stripePage(page);
  expect(page.url()).toBe(
    `https://accounts.stripe.com/r/acct_test#alu_test_${riverside}`,
  );

  // The owner comes back early: Stripe does not have everything yet.
  await page.goto(`${shared}/settings/payments`);
  await expect(page).toHaveURL(
    new RegExp(
      `^http://demo\\.localhost:3100/admin/payments/stripe\\?location=${riverside}&back=return$`,
    ),
  );
  await expect(
    page.getByRole("heading", { name: "The set-up is not finished yet" }),
  ).toBeVisible();
  await checkPage(page, "admin-stripe-early");

  // They continue, and this time Stripe's link is old when they use it.
  await page
    .getByRole("button", { name: "Continue the set-up on Stripe" })
    .click();
  await stripePage(page);
  await page.goto(`${shared}/settings/payments/refresh`);
  await expect(
    page.getByText("That set-up link no longer works"),
  ).toBeVisible();
  await expect(page).toHaveURL(/back=refresh$/);

  // They continue again and finish.
  await page
    .getByRole("button", { name: "Continue the set-up on Stripe" })
    .click();
  await stripePage(page);
  await request.post("http://localhost:4010/test/payment-account", {
    data: { locationId: riverside, state: "ACTIVE" },
  });
  await page.goto(`${shared}/settings/payments`);
  await expect(page.getByText("Card payments are ready")).toBeVisible();
  await checkPage(page, "admin-stripe-ready");
  await page.getByRole("link", { name: "Go to Payments" }).click();
  await expect(page.getByText("Payouts are on")).toBeVisible();
  expect(problems).toEqual([]);
});

test("an owner connects a Stripe account they already have", async ({
  page,
}) => {
  const problems = watch(page);
  await standInForStripe(page);
  await signIn(page, "owner", `/admin/payments?location=${riverside}`);
  const connect = page.getByRole("button", {
    name: "Connect a Stripe account you already have",
  });

  // Declined at Stripe: nothing changes.
  await connect.click();
  await stripePage(page);
  const state = new URL(page.url()).searchParams.get("state");
  await page.goto(
    `${shared}/settings/payments/connected?error=access_denied&state=${state}`,
  );
  await expect(page.getByText("The account was not connected")).toBeVisible();
  await expect(page.getByText(/Nothing was changed/)).toBeVisible();

  // A link that Stripe no longer takes says so and offers a new start.
  await connect.click();
  await stripePage(page);
  const second = new URL(page.url()).searchParams.get("state");
  await page.goto(
    `${shared}/settings/payments/connected?code=old-code&state=${second}`,
  );
  await expect(page.getByText("That link no longer works")).toBeVisible();
  await expect(page.getByText(/works once, for 15 minutes/)).toBeVisible();
  // Stripe's answer is taken out of the address.
  await expect(page).toHaveURL(/back=connected$/);

  // An answer to some other link is not passed on at all.
  await connect.click();
  await stripePage(page);
  await page.goto(
    `${shared}/settings/payments/connected?code=good-code&state=${second}`,
  );
  await expect(page.getByText("The account was not connected")).toBeVisible();
  expect(page.url()).not.toContain("good-code");

  // Accepted.
  await connect.click();
  await stripePage(page);
  const fresh = new URL(page.url()).searchParams.get("state");
  await page.goto(
    `${shared}/settings/payments/connected?code=good-code&state=${fresh}`,
  );
  await expect(page.getByText("Card payments are ready")).toBeVisible();
  await expect(page).toHaveURL(/back=connected$/);
  expect(problems.filter((problem) => !/422|409/.test(problem))).toEqual([]);

  // The note of where to go back to worked once: the same link again leads
  // nowhere, whatever it carries.
  await page.goto(
    `${shared}/settings/payments/connected?code=good-code&state=${fresh}`,
  );
  await expect(
    page.getByRole("heading", { name: "Go back to your restaurant’s admin" }),
  ).toBeVisible();
});

test("the pass-through sends nobody on without knowing their site", async ({
  page,
}) => {
  await page.goto(`${shared}/settings/payments?to=https://example.org`);
  await expect(
    page.getByRole("heading", { name: "Go back to your restaurant’s admin" }),
  ).toBeVisible();
  // It is not a restaurant's site, and has nothing else on it.
  const elsewhere = await page.goto(`${shared}/admin`);
  expect(elsewhere?.status()).toBe(404);
  // A restaurant's own address does not do the pass-through.
  const own = await page.goto("/settings/payments");
  expect(own?.status()).toBe(404);
});

test("a manager is not offered Stripe's set-up", async ({ page }) => {
  await signIn(page, "manager", `/admin/payments?location=${riverside}`);
  await expect(
    page.getByText("Refunds and flagged payments at Riverside"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Stripe/ })).toHaveCount(0);
  await page.goto(`/admin/payments/stripe?location=${riverside}`);
  await expect(
    page.getByText("Only an owner sets up card payments"),
  ).toBeVisible();
});

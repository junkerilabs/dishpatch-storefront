import { expect, type Page, test } from "@playwright/test";
import { checkPage } from "./check-page";
import { standInForStripe } from "./stripe-stand-in";

// Lotus takes cards. Stripe's script is a stand-in here (see
// stripe-stand-in.ts): these tests check what this site does around Stripe,
// not Stripe itself.
const site = "http://lotus.localhost:3100";
const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

async function toPayment(page: Page) {
  await page.goto(`${site}/menu`);
  await page.getByRole("link", { name: "Add Pad see ew" }).click();
  const sheet = page.getByRole("dialog", { name: "Pad see ew" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto(`${site}/checkout`);
  await page.getByLabel("Full name").fill("Asha Rai");
  await page.getByLabel("Email", { exact: true }).fill("asha@example.test");
  await page.getByLabel("Mobile number").fill("+12175550123");
  await expect(
    page.getByRole("radio", { name: "Credit or debit card" }),
  ).toBeChecked();
  // The surcharge is disclosed before the order is placed, in the backend's
  // own words.
  await expect(
    page.getByText("Credit cards add a 3% surcharge. Debit cards do not."),
  ).toBeVisible();
  await page.getByRole("button", { name: /Continue to payment/ }).click();
  await expect(page.getByRole("status").first()).toHaveText(
    "Order A-200 is ready to pay",
  );
}
const payWith = async (page: Page, card: string) => {
  await page.getByLabel("Card number").fill(card);
  await page.getByRole("button", { name: /^Pay/ }).click();
};
/** The payment arrived, and the guest is on the order's own page. */
const paid = async (page: Page) => {
  await expect(page).toHaveURL(/\/orders\/lookup\?token=link-200$/, {
    timeout: 12_000,
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Your order is confirmed",
  );
};
const cardTokens = async (page: Page) =>
  (await (await page.request.get(`${mock}/test/orders-placed`)).json())
    .cardTokens;

test("a guest pays by card on the restaurant's own Stripe account", async ({
  page,
}) => {
  const asked = await standInForStripe(page);
  await page.goto(`${site}/menu`);
  await page.goto(`${site}/cart`);
  // Stripe's script is for checkout only.
  expect(asked).toEqual([]);

  await toPayment(page);
  await expect(page.getByRole("button", { name: "Pay $13.50" })).toBeVisible();
  expect(asked).toHaveLength(1);
  expect(await page.evaluate("window.__stripeStartedWith")).toEqual([
    {
      key: "pk_test_e2e",
      stripeAccount: "acct_e2e",
      developerTools: { assistant: { enabled: false } },
    },
  ]);
  await expect(
    page.getByText("Credit cards add a 3% surcharge. Debit cards do not."),
  ).toBeVisible();
  await checkPage(page, "card-payment");

  await payWith(page, "ok");
  // What the backend charged, surcharge included.
  // Paid: on to the order's own page, which reads the backend's word.
  await paid(page);
  await expect(page.getByText("Paid online")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay/ })).toHaveCount(0);
  expect(await cardTokens(page)).toEqual(["ctoken_ok"]);

  // Once paid, the order's link is no longer kept in the tab.
  expect(
    await page.evaluate(() => JSON.stringify({ ...sessionStorage })),
  ).not.toContain("link-200");
  await page.goto(`${site}/checkout`);
  await expect(page.getByRole("button", { name: /^Pay/ })).toHaveCount(0);
});

test("the bank's extra check finishes the payment", async ({ page }) => {
  await standInForStripe(page);
  await toPayment(page);
  await payWith(page, "bank");
  await paid(page);
  expect(await page.evaluate("window.__bankCheckFor")).toBe(
    "pi_e2e_secret_e2e",
  );
});

test("a payment still processing says so, takes no second card, then shows the answer", async ({
  page,
}) => {
  await standInForStripe(page);
  await toPayment(page);
  await payWith(page, "slow");
  await expect(
    page.getByText("Your payment is being processed."),
  ).toBeVisible();
  await expect(page.getByText("You do not need to pay again.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay/ })).toHaveCount(0);
  await expect(page.getByLabel("Card number")).toHaveCount(0);
  // The page asks again by itself, and the bank has answered.
  await paid(page);
  expect(await cardTokens(page)).toEqual(["ctoken_slow"]);
});

test("a refused card keeps the order and takes another card", async ({
  page,
}) => {
  await standInForStripe(page);
  await toPayment(page);
  await payWith(page, "declined");
  await expect(
    page.getByText("Your card was not accepted, and nothing was charged."),
  ).toBeVisible();
  await expect(page.getByText("Your card was declined")).toBeVisible();
  await expect(
    page.getByText("Your order is saved, with every detail."),
  ).toBeVisible();
  await expect(
    page.getByText(/Nothing has been charged. Still stuck\? Call/),
  ).toBeVisible();
  // The order is still the same one, waiting to be paid.
  await expect(page.getByText("Order A-200 is ready to pay")).toBeVisible();
  await checkPage(page, "card-declined");
  await page.getByLabel("Card number").fill("ok");
  await page.getByRole("button", { name: /Try payment again/ }).click();
  await paid(page);
  expect(await cardTokens(page)).toEqual(["ctoken_declined", "ctoken_ok"]);
  // One order, not two.
  expect(
    (await (await page.request.get(`${mock}/test/orders-placed`)).json()).count,
  ).toBe(1);
});

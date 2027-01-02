import { expect, type Page, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage } from "./check-page";
import { standInForStripe } from "./stripe-stand-in";

// "cards" is Lotus on a backend whose location says how to start Stripe
// (KAN-338): the card form is on checkout, before the order exists. Stripe's
// script is a stand-in (see stripe-stand-in.ts).
const site = "http://cards.localhost:3100";
const cardsOnly = "http://cardsonly.localhost:3100";
const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

const checkoutForm = (page: Page) =>
  page.getByRole("form", { name: "Checkout" });
const total = (page: Page) =>
  page.getByTestId("total").filter({ visible: true });
async function toCheckout(page: Page, from = site) {
  await page.goto(`${from}/menu`);
  await page.getByRole("link", { name: "Add Pad see ew" }).click();
  const sheet = page.getByRole("dialog", { name: "Pad see ew" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto(`${from}/checkout`);
  await page.getByLabel("Full name").fill("Asha Rai");
  await page.getByLabel("Email").fill("asha@example.test");
  await page.getByLabel("Mobile number").fill("(217) 555-0123");
  await expect(
    page.getByRole("radio", { name: "Credit or debit card" }),
  ).toBeChecked();
  await expect(page.getByLabel("Card number")).toBeVisible();
}
const place = (page: Page) =>
  page.getByRole("button", { name: /Place pickup order/ }).click();
const paid = async (page: Page) => {
  await expect(page).toHaveURL(/\/orders\/lookup\?token=link-200$/, {
    timeout: 12_000,
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Your order is confirmed",
  );
};
const seen = async (page: Page) =>
  (await page.request.get(`${mock}/test/orders-placed`)).json();

test("the card form is on checkout, and one press places the order and pays", async ({
  page,
  browser,
}) => {
  const asked = await standInForStripe(page);
  await toCheckout(page);
  // Stripe is started for this location's own account, for the total shown.
  expect(asked).toHaveLength(1);
  expect(await page.evaluate("window.__stripeStartedWith")).toEqual([
    {
      key: "pk_test_e2e",
      stripeAccount: "acct_e2e",
      developerTools: { assistant: { enabled: false } },
    },
  ]);
  await expect(total(page)).toHaveText("$13.50");
  // A credit card pays a surcharge here: both totals are beside the button,
  // and Stripe's fields and a wallet's sheet have the higher one.
  await expect(
    page.getByRole("button", { name: /Place pickup order/ }),
  ).toContainText("$13.91 by credit card");
  // A card, Apple Pay and Google Pay, and nothing else: no Link, and nothing
  // the restaurant's Stripe Dashboard has switched on.
  expect(await page.evaluate("window.__elementsOptions")).toEqual([
    {
      mode: "payment",
      amount: 1391,
      currency: "usd",
      allowedPaymentMethodTypes: ["card"],
    },
  ]);
  expect(await page.evaluate("window.__formOptions")).toMatchObject({
    payment: { wallets: { link: "never" } },
    expressCheckout: {
      paymentMethodOrder: ["apple_pay", "google_pay"],
      paymentMethods: {
        applePay: "always",
        googlePay: "always",
        amazonPay: "never",
        klarna: "never",
        link: "never",
        paypal: "never",
      },
    },
  });
  // Two buttons of one size, and far enough apart to read as two.
  const [apple, google] = await Promise.all(
    ["Apple Pay", "Google Pay"].map((name) =>
      page.getByRole("button", { name }).boundingBox(),
    ),
  );
  if (!apple || !google) throw new Error("A wallet's button is missing.");
  expect(google.x - apple.x - apple.width).toBeCloseTo(12, 0);
  expect(google.width).toBeCloseTo(apple.width, 0);
  expect([apple.height, google.height]).toEqual([52, 52]);
  await expect(
    page.getByText(/Card details go straight to our payment provider/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Continue to payment/ }),
  ).toHaveCount(0);
  await checkPage(page, "card-first");
  if (boardsDir())
    await besideBoard(browser, page, "ThemeHimalCheckout", "checkout-card");

  // A card that cannot be read stops here: no order is left unpaid.
  await place(page);
  await expect(
    checkoutForm(page).getByText("Your card number is incomplete."),
  ).toBeVisible();
  expect((await seen(page)).count).toBe(0);

  await page.getByLabel("Card number").fill("ok");
  await place(page);
  await paid(page);
  await expect(page.getByText("Paid online")).toBeVisible();
  const after = await seen(page);
  expect(after.count).toBe(1);
  expect(JSON.parse(after.last)).toMatchObject({
    paymentMethod: "ONLINE",
    guest: { phone: "+12175550123" },
  });
  expect(after.cardTokens).toEqual(["ctoken_ok"]);
});

test("Apple Pay and Google Pay stand side by side, and one press of either pays once", async ({
  page,
}) => {
  await standInForStripe(page);
  await toCheckout(page);
  const form = checkoutForm(page);
  const apple = form.getByRole("button", { name: "Apple Pay" });
  const google = form.getByRole("button", { name: "Google Pay" });
  await expect(apple).toHaveCount(1);
  await expect(google).toHaveCount(1);
  const [a, g] = [await apple.boundingBox(), await google.boundingBox()];
  expect(a?.y).toBe(g?.y);
  expect(a?.x).toBeLessThan(g?.x ?? 0);
  await expect(form.getByText("or pay another way")).toBeVisible();

  // A detail left out: the guest is taken to it, and no wallet opens.
  await page.getByLabel("Full name").fill("");
  await google.click();
  await expect(page.getByLabel("Full name")).toBeFocused();
  const pay = page.getByRole("button", { name: "Pay with the wallet" });
  await expect(pay).toHaveCount(0);
  await page.getByLabel("Full name").fill("Asha Rai");

  // Closed without paying: nothing is ordered, and it opens again.
  await apple.click();
  await page.getByRole("button", { name: "Close the wallet" }).click();
  expect((await seen(page)).count).toBe(0);

  // From paying at pickup, the first press moves the choice and says so.
  await page.getByRole("radio", { name: /Pay at pickup/ }).check();
  await google.click();
  await expect(
    page.getByRole("radio", { name: "Credit or debit card" }),
  ).toBeChecked();
  await expect(form.getByText(/Press the button once more/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Place pickup order/ }),
  ).toBeEnabled();
  await google.click();
  await pay.click();
  await paid(page);
  await expect(page.getByText("Paid online")).toBeVisible();
  expect((await seen(page)).count).toBe(1);
});

test("the card form follows the total", async ({ page }) => {
  await standInForStripe(page);
  await toCheckout(page);
  await expect(total(page)).toHaveText("$13.50");
  // A tip changes the total, and Stripe's fields are told the new amount.
  await page.getByRole("button", { name: "Other" }).click();
  await page.getByLabel(/Tip amount/).fill("2.00");
  await expect(total(page)).toHaveText("$15.50");
  await expect
    .poll(async () =>
      (
        (await page.evaluate("window.__elementsUpdates")) as {
          amount?: number;
        }[]
      ).map((one) => one.amount),
    )
    .toEqual([1591]);
  // Paying at pickup needs no card.
  await page.getByRole("radio", { name: "Pay at pickup" }).check();
  await expect(page.getByLabel("Card number")).toHaveCount(0);
  await page.getByRole("radio", { name: "Credit or debit card" }).check();
  await expect(page.getByLabel("Card number")).toBeVisible();
});

test("a refused card keeps the order, and a new card pays for the same one", async ({
  page,
}) => {
  await standInForStripe(page);
  await toCheckout(page);
  await page.getByLabel("Card number").fill("declined");
  await place(page);
  await expect(page.getByText("Your card was declined")).toBeVisible();
  await expect(
    page.getByText("Your card was not accepted, and nothing was charged."),
  ).toBeVisible();
  await expect(page.getByText("Order A-200 is ready to pay")).toBeVisible();
  await checkPage(page, "card-first-declined");
  await page.getByLabel("Card number").fill("ok");
  await page.getByRole("button", { name: /Try payment again/ }).click();
  await paid(page);
  const after = await seen(page);
  expect(after.cardTokens).toEqual(["ctoken_declined", "ctoken_ok"]);
  expect(after.count).toBe(1);
});

test("where cards alone are taken, the token is sent again after the bank's check", async ({
  page,
}) => {
  await standInForStripe(page);
  await toCheckout(page, cardsOnly);
  expect(await page.evaluate("window.__elementsOptions")).toEqual([
    {
      mode: "payment",
      amount: 1391,
      currency: "usd",
      allowedPaymentMethodTypes: ["card"],
    },
  ]);
  await page.getByLabel("Card number").fill("bankagain");
  await place(page);
  await paid(page);
  expect(await seen(page)).toMatchObject({
    cardTokens: ["ctoken_bankagain", "ctoken_bankagain"],
    count: 1,
  });
});

test("the bank's extra check finishes the payment", async ({ page }) => {
  await standInForStripe(page);
  await toCheckout(page);
  await page.getByLabel("Card number").fill("bank");
  await place(page);
  await paid(page);
  expect((await seen(page)).cardTokens).toEqual(["ctoken_bank"]);
});

test("a total that changed is shown, and paid only on another press", async ({
  page,
}) => {
  await standInForStripe(page);
  await toCheckout(page);
  await page.getByRole("button", { name: /note for the kitchen/i }).click();
  await page.getByLabel(/note for the kitchen/i).fill("The price moves");
  await page.getByLabel("Card number").fill("ok");
  await place(page);
  await expect(
    page.getByText(
      "The total changed while you were checking out. It is now $14.91.",
    ),
  ).toBeVisible();
  // Nothing is charged until the guest has seen the new total and pressed.
  expect((await seen(page)).cardTokens).toEqual([]);
  await page.getByRole("button", { name: "Pay $14.91" }).click();
  await paid(page);
  expect((await seen(page)).cardTokens).toEqual(["ctoken_ok"]);
});

/** To checkout by the site's own links: the tab keeps the pages it left. */
async function orderAgain(page: Page) {
  const link = (href: string) =>
    page.locator(`a[href="${href}"]`).filter({ visible: true }).first();
  await link("/menu").click();
  await page.getByRole("link", { name: "Add Pad see ew" }).click();
  const sheet = page.getByRole("dialog", { name: "Pad see ew" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page
    .getByRole("link", { name: /Cart, 1 item/ })
    .first()
    .click();
  await page.getByRole("link", { name: /Go to checkout/ }).click();
  await expect(page).toHaveURL(/\/checkout$/);
}

for (const way of ["Credit or debit card", "Pay at pickup"])
  test(`a second order in the same tab is a new one (${way})`, async ({
    page,
  }) => {
    await standInForStripe(page);
    await page.goto(`${site}/menu`);
    for (const count of [1, 2]) {
      await orderAgain(page);
      await expect(checkoutForm(page)).toBeVisible();
      await expect(total(page)).toHaveText("$13.50");
      // The order before this one is over, and nothing of it is left here.
      await expect(page.getByText(/Order A-200|Order received/)).toHaveCount(0);
      await page.getByLabel("Full name").fill("Asha Rai");
      await page.getByLabel("Email").fill("asha@example.test");
      await page.getByLabel("Mobile number").fill("(217) 555-0123");
      await page.getByRole("radio", { name: way }).check();
      if (way !== "Pay at pickup")
        await page.getByLabel("Card number").fill("ok");
      await place(page);
      await paid(page);
      expect((await seen(page)).count).toBe(count);
    }
  });

test("a signed-in customer's form can show and save their cards, a guest's cannot", async ({
  page,
}) => {
  await standInForStripe(page);
  await toCheckout(page);
  const secrets = () =>
    page.evaluate<(string | undefined)[]>(
      "window.__elementsOptions.map((made) => made.customerSessionClientSecret)",
    );
  expect(await secrets()).toEqual([undefined]);
  await page.goto(`${site}/sign-in?next=%2Fcheckout`);
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill("customer@demo.example");
  await form.getByLabel("Password", { exact: true }).fill("right");
  await form.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByLabel("Card number")).toBeVisible();
  // Made once, with the secret: never first without it.
  expect(await secrets()).toEqual(["cuss_secret_e2e"]);
});

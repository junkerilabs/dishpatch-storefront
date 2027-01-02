import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

/** One chicken momo in the cart, and on to checkout. */
async function toCheckout(page: Page) {
  await page.goto("/menu");
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto("/cart");
  await page.getByRole("link", { name: "Go to checkout" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout");
}

test("checkout asks for offers with an empty box that the keyboard reaches", async ({
  page,
}) => {
  const problems = watch(page);
  await toCheckout(page);
  const box = page
    .getByRole("checkbox", { name: /^Email me offers from / })
    .filter({ visible: true });
  await expect(box).not.toBeChecked();
  await box.focus();
  await page.keyboard.press("Space");
  await expect(box).toBeChecked();
  await checkPage(page, "checkout-offers");
  expect(problems).toEqual([]);
});

test("the link in an offer stops them without signing in, and can be undone", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/offers/stop?token=good-token");
  await expect(
    page.getByRole("heading", { name: "You won’t get our offers any more" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/offers\/stop$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  await checkPage(page, "guest-offers-stopped");
  await page.getByRole("button", { name: "Send me offers again" }).click();
  await expect(
    page.getByRole("heading", { name: "You get our offers again" }),
  ).toBeVisible();

  await page.goto("/offers/stop?token=unknown");
  await expect(
    page.getByRole("heading", { name: "We don’t know this link" }),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test("a customer switches offers on in the account", async ({ page }) => {
  await page.goto("/sign-in?next=%2Faccount");
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill("customer@demo.example");
  await form.getByLabel("Password", { exact: true }).fill("right");
  await form.getByRole("button", { name: "Sign in" }).click();
  const offers = page.getByRole("switch", { name: /Offers by email/ });
  await expect(offers).toBeEnabled();
  await expect(offers).not.toBeChecked();
  await offers.click();
  await expect(page.getByText("Offers by email are on.")).toBeVisible();
  await page.reload();
  await expect(offers).toBeChecked();
});

test("the button in an offer's email puts its code on the order", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/menu?coupon=AB12CD34");
  await expect(page.getByText("AB12CD34 is on your order")).toBeVisible();
  await expect(page).toHaveURL(/\/menu$/);
  await checkPage(page, "menu-offer-code");
  expect(problems).toEqual([]);
});

import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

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
const fill = async (page: Page, phone = "+12175550123") => {
  await page.getByLabel("Name").fill("Asha Rai");
  await page.getByLabel("Email").fill("asha@example.test");
  await page.getByLabel("Phone").fill(phone);
};
const total = (page: Page) => page.getByTestId("total");
const placedCount = async (page: Page) =>
  (await (await page.request.get(`${mock}/test/orders-placed`)).json()).count;

test("a guest checks out: full price, promo code, tip, and one order", async ({
  page,
}) => {
  const problems = watch(page);
  await toCheckout(page);
  await expect(total(page)).toHaveText("$13.50");
  await expect(page.getByText("Tax", { exact: true })).toBeVisible();
  await checkPage(page, "checkout");

  // A wrong code is explained before any order exists.
  const code = page.getByRole("textbox", { name: "Promo code" });
  await code.fill("NOPE");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("We do not know that code.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Place order/ }),
  ).toBeDisabled();
  expect(await placedCount(page)).toBe(0);

  // A real code changes the total, and so does a tip.
  await code.fill("MOMO10");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(total(page)).toHaveText("$12.15");
  await expect(page.getByText("MOMO10 is applied.")).toBeVisible();
  await page.getByLabel(/Add a tip/).fill("2.00");
  await expect(total(page)).toHaveText("$14.15");

  // The phone number the server refuses lands on its field.
  await fill(page, "5550123");
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.getByText("Not a phone number")).toBeVisible();
  await expect(page.getByLabel("Phone")).toBeFocused();
  expect(await placedCount(page)).toBe(0);

  await page.getByLabel("Phone").fill("+12175550123");
  // A double tap makes one order.
  await page.getByRole("button", { name: /Place order/ }).dblclick();
  // A cash order has nothing to pay: straight to the order's own page.
  await expect(page).toHaveURL(/\/orders\/lookup\?token=link-200$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Your order is confirmed",
  );
  await expect(
    page.getByText("Order #A-200", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText("$14.15")).toBeVisible();
  expect(await placedCount(page)).toBe(1);

  // A reload shows the same order, and the cart is empty.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Your order is confirmed",
  );
  expect(await placedCount(page)).toBe(1);
  await page.goto("/cart");
  await expect(page.getByText(/Your order is empty/)).toBeVisible();
  expect(problems).toEqual([]);
});

test("checkout with nothing in the order sends the guest to the menu", async ({
  page,
}) => {
  await page.goto("/checkout");
  await expect(page.getByText(/nothing to check out yet/)).toBeVisible();
  await expect(page.getByRole("link", { name: "See the menu" })).toBeVisible();
});

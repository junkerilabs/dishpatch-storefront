import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

const addMomo = async (page: Page) => {
  await page.goto("/menu");
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
};

test("the order is kept across a reload, with the server's prices", async ({
  page,
}) => {
  const problems = watch(page);
  await addMomo(page);
  await page.goto("/cart");
  const line = page.getByRole("listitem").filter({ hasText: "Chicken momo" });
  await expect(line).toContainText("$12.50");
  await line.getByRole("button", { name: "One more" }).click();
  await expect(line).toContainText("$25.00");
  await expect(page.getByText("Subtotal")).toBeVisible();
  await checkPage(page, "cart");

  await page.reload();
  await expect(line).toContainText("$25.00");
  // The header's cart shows how many items there are.
  await expect(
    page.getByRole("link", { name: "Cart, 2 items" }).first(),
  ).toBeVisible();

  await line.getByRole("button", { name: /Remove/ }).click();
  await expect(page.getByText(/Your order is empty/)).toBeVisible();
  expect(problems).toEqual([]);
});

test("two open tabs stay in step", async ({ context, page }) => {
  await addMomo(page);
  await page.goto("/cart");
  const other = await context.newPage();
  await other.goto("/cart");
  const here = page.getByRole("listitem").filter({ hasText: "Chicken momo" });
  const there = other.getByRole("listitem").filter({ hasText: "Chicken momo" });
  await expect(there).toBeVisible();

  await here.getByRole("button", { name: "One more" }).click();
  await expect(there).toContainText("$25.00");
  await there.getByRole("button", { name: /Remove/ }).click();
  await expect(page.getByText(/Your order is empty/)).toBeVisible();
});

test("one restaurant's order never shows on another's site", async ({
  page,
}) => {
  await addMomo(page);
  await page.goto("http://lotus.localhost:3100/cart");
  await expect(page.getByText(/Your order is empty/)).toBeVisible();
});

test("the menu shows the order beside it, or a bar to open it on a phone", async ({
  page,
}) => {
  await addMomo(page);
  const phone = (page.viewportSize()?.width ?? 0) <= 700;
  if (phone) {
    const bar = page.getByRole("link", { name: /View order · 1 item/ });
    await expect(bar).toBeVisible();
    await bar.click();
    await expect(page).toHaveURL(/\/cart$/);
  } else {
    const aside = page.getByRole("complementary", { name: "Your order" });
    await expect(aside).toContainText("Chicken momo");
    await expect(aside).toContainText("$12.50");
  }
});

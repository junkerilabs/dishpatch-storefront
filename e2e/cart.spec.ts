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
  const narrow = (page.viewportSize()?.width ?? 0) <= 960;
  if (narrow) {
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

test("the cart's own page: the summary, the order's details and the owner's picks", async ({
  page,
}) => {
  const problems = watch(page);
  // A thali, so the owner's pick (the momo) is not in the order yet.
  await page.goto("/menu");
  await page
    .getByRole("link", { name: "Choose options for Thali plate" })
    .click();
  const thali = page.getByRole("dialog", { name: "Thali plate" });
  await thali.getByRole("radio", { name: "Paneer" }).check();
  await thali.getByRole("button", { name: /Add to order/ }).click();
  await expect(thali).toBeHidden();

  await page.getByRole("link", { name: "Cart, 1 item" }).first().click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Your order" }),
  ).toBeVisible();
  await expect(page.getByText(/^1 item · pickup from /)).toBeVisible();
  const summary = page.getByRole("complementary", { name: "Order summary" });
  await expect(summary.getByTestId("total")).toHaveText("$13.50");
  await expect(
    summary.getByRole("link", { name: /Go to checkout/ }),
  ).toContainText("$13.50");

  // "Change" opens the order's details here, and the cart stays.
  await page.getByRole("link", { name: /^Change/ }).click();
  const details = page.getByRole("dialog", { name: "Order details" });
  await expect(details).toBeVisible();
  await details.getByRole("button", { name: /Update order/ }).click();
  await expect(details).toBeHidden();
  await expect(page).toHaveURL(/\/cart$/);

  // The owner's pick is added in the dish sheet without leaving the cart.
  const picks = page.getByRole("region", { name: "Most ordered" });
  await picks
    .getByRole("link", { name: "Chicken momo: add to your order" })
    .click();
  const momo = page.getByRole("dialog", { name: "Chicken momo" });
  await momo.getByRole("button", { name: /Add to order/ }).click();
  await expect(momo).toBeHidden();
  await expect(page).toHaveURL(/\/cart$/);
  const items = page.getByRole("region", { name: "Items in your order" });
  await expect(items.getByRole("listitem")).toHaveCount(2);
  // In the order now, so no longer offered.
  await expect(picks).toHaveCount(0);

  // A line is changed in the same sheet.
  await items.getByRole("link", { name: "Edit Thali plate" }).click();
  await expect(page).toHaveURL(/\/cart\?item=/);
  await expect(thali).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(thali).toBeHidden();
  // The new price has arrived: the figures are greyed while it is asked.
  await expect(summary.locator("[aria-busy=true]")).toHaveCount(0);
  await checkPage(page, "cart-page");

  await page.getByRole("link", { name: "← Back to the menu" }).click();
  await expect(page).toHaveURL(/\/menu$/);
  expect(problems).toEqual([]);
});

test.describe("on a tablet held upright", () => {
  test.use({ viewport: { width: 834, height: 1112 } });

  test("the menu keeps its full width, with the bar to open the order", async ({
    page,
  }) => {
    const problems = watch(page);
    await addMomo(page);
    await expect(
      page.getByRole("complementary", { name: "Your order" }),
    ).toBeHidden();
    // The dishes are two across, which the column did not leave room for.
    const cards = page.locator("[data-category]").first().getByRole("listitem");
    const [first, second] = await Promise.all([
      cards.nth(0).boundingBox(),
      cards.nth(1).boundingBox(),
    ]);
    expect(second?.y).toBe(first?.y);
    // The picked dishes' photos are four across, so the menu stays in view.
    const pick = await page
      .locator("section[aria-labelledby='menu-picks'] li")
      .first()
      .boundingBox();
    expect(pick?.width).toBeLessThan(240);
    // Nothing runs off the side of the page.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const bar = page.getByRole("link", { name: /View order · 1 item/ });
    await expect(bar).toBeVisible();
    await bar.click();
    await expect(page).toHaveURL(/\/cart$/);
    expect(problems).toEqual([]);
  });
});

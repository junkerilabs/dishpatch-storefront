import { expect, test } from "@playwright/test";
import { knownThemes } from "@/storefront/site/options";
import { checkPage, onPhone, watch } from "./check-page";

const site = "http://nopay.localhost:3100";
// The mock backend's ids: its first location and its first dish.
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;
const message =
  /This location is not taking online orders right now\. You can still read the menu/;

test("a restaurant with no way to pay says so on the menu, before anything is added", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto(`${site}/menu`);
  await expect(
    page.getByRole("heading", { level: 1, name: /menu$/ }),
  ).toBeVisible();
  const notice = page.locator("[data-no-orders]");
  await expect(notice).toHaveCount(1);
  await expect(notice).toContainText(message);
  await checkPage(page, "menu-no-orders");

  // The menu can still be read, and a dish opened, but nothing is added.
  await page.getByRole("link", { name: /^Add / }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(message);
  await expect(
    dialog.getByRole("button", { name: /Add to order/ }),
  ).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("the cart and checkout show the same single message", async ({ page }) => {
  await page.goto(`${site}/cart`);
  // An order started earlier, before the restaurant stopped taking payment.
  await page.evaluate(
    ([id, item]) =>
      localStorage.setItem(
        `dishpatch.cart.${id}`,
        JSON.stringify({
          v: 1,
          savedAt: Date.now(),
          lines: [{ key: "a", itemId: item, choiceIds: [], quantity: 1 }],
        }),
      ),
    [uuid(9), uuid(1)],
  );
  await page.reload();
  const notice = page.locator("[data-no-orders]");
  await expect(notice).toHaveCount(1);
  await expect(notice).toContainText(message);
  await expect(
    page.getByRole("link", { name: /Go to checkout/ }),
  ).toHaveAttribute("aria-disabled", "true");
  await checkPage(page, "cart-no-orders");

  await page.goto(`${site}/checkout`);
  await expect(notice).toHaveCount(1);
  await expect(notice).toContainText(message);
  await expect(page.getByText(/not taking online orders/)).toHaveCount(1);
  await expect(page.getByLabel("Full name")).toHaveCount(0);
  await checkPage(page, "checkout-no-orders");
});

test("its home page leads to the menu, in every theme, and offers no order", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const problems = watch(page);
  const orders = page.getByRole("link", { name: /order/i });
  const menu = page
    .getByRole("link", { name: "View the menu" })
    .filter({ visible: true });
  await page.goto(site);
  await expect(menu.first()).toHaveAttribute("href", "/menu");
  await expect(orders).toHaveCount(0);
  if (onPhone(page))
    await expect(page.locator("[data-order-bar]")).toHaveText("View the menu");
  await checkPage(page, "home-no-orders");
  expect(problems).toEqual([]);

  // These have photos on a host that is not there, which the browser reports.
  for (const theme of knownThemes) {
    await page.goto(`http://${theme.toLowerCase()}-nopay.localhost:3100`);
    await expect(menu.first(), theme).toBeVisible();
    await expect(orders, theme).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      theme,
    ).toBe(true);
  }
});

test("a restaurant with a way to pay shows no such message", async ({
  page,
}) => {
  await page.goto("/menu");
  await expect(
    page.getByRole("heading", { level: 1, name: /menu$/ }),
  ).toBeVisible();
  await expect(page.locator("[data-no-orders]")).toHaveCount(0);
});

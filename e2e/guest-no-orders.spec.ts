import { expect, type Page, test } from "@playwright/test";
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
  await anOrder(page);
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

// Themes with different menus and headers, by the first word of their address.
const looks = ["himal", "corner", "stack", "kaito", "chowk"];
const anOrder = (page: Page) =>
  page.evaluate(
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

test("with online orders switched off, the menu, a dish, the cart and checkout say so", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const notice = page.locator("[data-no-orders]");
  const plan = page.getByRole("group", { name: "Pickup or delivery" });
  for (const look of looks) {
    const off = `http://${look}-off.localhost:3100`;
    await page.goto(`${off}/menu`);
    await expect(notice, look).toBeVisible();
    await expect(notice).toContainText(message);
    await expect(page.getByText(/We are closed right now/)).toHaveCount(0);
    // Nothing to choose for an order that cannot be placed.
    await expect(plan).toHaveCount(0);
    await checkPage(page, `off-${look}-menu`);

    // The plus on the home page opens the dish: to read, not to order.
    await page.goto(off);
    await page
      .getByRole("link", { name: /^(Add|Choose options for) / })
      .filter({ visible: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog, look).toContainText(message);
    await expect(
      dialog.getByRole("button", { name: /Add to order/ }),
    ).toHaveCount(0);
    await checkPage(page, `off-${look}-dish`);

    await anOrder(page);
    const checked = page.waitForResponse(/\/cart-check$/);
    await page.goto(`${off}/cart`);
    // The backend refuses the cart as closed: no second message about it.
    expect((await checked).status()).toBe(409);
    await expect(notice, look).toBeVisible();
    await expect(page.getByText(/closed right now/)).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /Go to checkout/ }),
    ).toHaveAttribute("aria-disabled", "true");
    await checkPage(page, `off-${look}-cart`);

    await page.goto(`${off}/checkout`);
    await expect(notice, look).toBeVisible();
    await expect(page.getByLabel("Full name")).toHaveCount(0);
    await checkPage(page, `off-${look}-checkout`);
  }
});

test("a location that is only closed right now still takes dishes for later", async ({
  page,
}) => {
  test.setTimeout(180_000);
  for (const look of looks) {
    const shut = `http://${look}-shut.localhost:3100`;
    await page.goto(shut);
    await page
      .getByRole("link", { name: /^(Add|Choose options for) / })
      .filter({ visible: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("button", { name: /Add to order/ }),
      look,
    ).toBeVisible();
    await expect(page.locator("[data-no-orders]")).toHaveCount(0);

    await page.goto(`${shut}/menu`);
    await expect(
      page.getByRole("group", { name: "Pickup or delivery" }),
      look,
    ).toBeVisible();

    await anOrder(page);
    await page.goto(`${shut}/checkout`);
    await expect(page.getByLabel("Full name"), look).toBeVisible();
    await expect(page.locator("[data-no-orders]")).toHaveCount(0);
  }
});

import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

const onePixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const site = (theme: string) => `http://${theme}-demo.localhost:3100`;
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1000;
const box = async (
  page: Page,
  role: "heading" | "navigation",
  name: string,
) => {
  const found = await page.getByRole(role, { name }).first().boundingBox();
  if (!found) throw new Error(`${name} is not on the page`);
  return found;
};

test.beforeEach(async ({ page }) => {
  // The test restaurant's photos have no real address.
  await page.route("https://photos.test/**", (route) =>
    route.fulfill({ contentType: "image/png", body: onePixel }),
  );
});

/** One theme of each layout, and whether the order sits beside the menu. */
const layouts = [
  { theme: "marquee", layout: "CARDS_WITH_CART", beside: true },
  { theme: "stack", layout: "PHOTO_GRID", beside: false },
  { theme: "corner", layout: "SIDE_CATEGORIES", beside: true },
  { theme: "table", layout: "PRINTED_MENU", beside: false },
];

for (const { theme, layout, beside } of layouts)
  test(`the ${theme} theme draws its menu as ${layout}, and a guest can order from it`, async ({
    page,
  }) => {
    const problems = watch(page);
    await page.goto(`${site(theme)}/menu`);
    await expect(page.locator("[data-menu-layout]")).toHaveAttribute(
      "data-menu-layout",
      layout,
    );
    await expect(
      page.getByRole("heading", { level: 2, name: "Mains" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sold out: Thukpa" }),
    ).toHaveAttribute("aria-disabled", "true");

    // The order is beside the menu only where the layout keeps it there.
    const column = page.getByRole("complementary", { name: "Your order" });
    if (beside && wide(page)) await expect(column).toBeVisible();
    else await expect(column).toBeHidden();

    // Nothing is wider than the screen.
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await checkPage(page, `menu-${theme}`);

    await page.getByRole("link", { name: "Add Chicken momo" }).click();
    const sheet = page.getByRole("dialog", { name: "Chicken momo" });
    await sheet.getByRole("button", { name: /Add to order/ }).click();
    await expect(sheet).toBeHidden();
    // The page is still again once the keyboard is back on the dish.
    await expect(
      page.getByRole("link", { name: "Add Chicken momo" }),
    ).toBeFocused();
    // Without the column, the bar is the way to the order at every width.
    if (!beside || !wide(page))
      await expect(
        page.getByRole("link", { name: /^View order · 1 item/ }),
      ).toBeVisible();

    const search = page.getByRole("searchbox", { name: "Search the menu" });
    await search.fill("thali");
    await expect(page.getByRole("heading", { level: 3 })).toHaveText([
      "Thali plate",
    ]);
    expect(problems).toEqual([]);
  });

test("side categories sit to the left of the dishes on a wide screen", async ({
  page,
}) => {
  test.skip(!wide(page), "a phone keeps the categories in a row above");
  await page.goto(`${site("corner")}/menu`);
  const categories = await box(page, "navigation", "Menu categories");
  const mains = await box(page, "heading", "Mains");
  expect(categories.x + categories.width).toBeLessThanOrEqual(mains.x);
  await expect(
    page
      .getByRole("navigation", { name: "Menu categories" })
      .getByRole("link", { name: /Mains/ }),
  ).toContainText("2");
});

test("the printed menu runs in two columns on a wide screen, and shows no photos", async ({
  page,
}) => {
  await page.goto(`${site("table")}/menu`);
  await expect(page.locator("[data-category] img")).toHaveCount(0);
  const mains = await box(page, "heading", "Mains");
  const sets = await box(page, "heading", "Sets");
  if (wide(page)) expect(sets.x).toBeGreaterThan(mains.x + mains.width / 2);
  else expect(sets.y).toBeGreaterThan(mains.y);
});

test("a design that names a layout gets it, whatever its theme", async ({
  page,
}) => {
  // The demo restaurant's theme draws a photo grid, and its design asks for cards.
  await page.goto("/menu");
  await expect(page.locator("[data-menu-layout]")).toHaveAttribute(
    "data-menu-layout",
    "CARDS_WITH_CART",
  );
});

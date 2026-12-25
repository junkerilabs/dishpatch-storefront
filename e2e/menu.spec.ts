import { expect, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test("a guest browses and searches the menu", async ({ page }) => {
  const problems = watch(page);
  const response = await page.goto("/menu");
  // The menu is in the page as it arrives, for search engines.
  const html = (await response?.text()) ?? "";
  expect(html).toContain("Chicken momo");
  expect(html).toContain("$12.50");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Namche Kitchen menu",
  );
  await expect(
    page.getByRole("heading", { level: 2, name: "Mains" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Add Chicken momo" }),
  ).toHaveAttribute("href", /^\/menu\?item=/);
  // A sold-out dish cannot be added, and says so.
  await expect(
    page.getByRole("button", { name: "Sold out: Thukpa" }),
  ).toHaveAttribute("aria-disabled", "true");
  await checkPage(page, "menu");

  const search = page.getByRole("searchbox", { name: "Search the menu" });
  await search.fill("momo");
  await expect(page.getByRole("heading", { level: 3 })).toHaveText([
    "Chicken momo",
  ]);
  await search.fill("pizza");
  await expect(page.getByText("Nothing on the menu matches")).toBeVisible();
  await page.getByRole("button", { name: "Show the whole menu" }).click();
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(2);

  // The order summary sits beside the menu on a desktop only.
  const phone = (page.viewportSize()?.width ?? 0) <= 700;
  await expect(
    page.getByRole("complementary", { name: "Your order" }),
  ).toBeVisible({ visible: !phone });
  expect(problems).toEqual([]);
});

test("each restaurant's menu page shows its own dishes", async ({ page }) => {
  await page.goto("http://lotus.localhost:3100/menu");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Lotus Thai menu",
  );
  await expect(page.getByRole("heading", { name: "Pad see ew" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Chicken momo" })).toHaveCount(
    0,
  );
});

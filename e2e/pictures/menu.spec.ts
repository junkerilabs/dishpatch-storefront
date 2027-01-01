import { expect, test } from "@playwright/test";
import { accounts, password, pressSignIn } from "../local/backend";

/** The demo restaurant's dishes all sit on the location's own menu. */
test("Menu opens where the dishes are", async ({ page }) => {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await page.goto("/admin/menu");
  const shared = page.getByRole("button", { name: "Every location" });
  const own = page.getByRole("button", { name: /only$/ });
  const picture = (name: string) =>
    page.screenshot({ path: `pictures/${name}.jpg`, type: "jpeg", quality: 70 });
  await expect(own).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-item]").first()).toBeVisible();
  await picture("menu-after");
  await shared.click();
  await expect(page.getByText("No categories on this menu yet.")).toBeVisible();
  await expect(shared).toHaveAttribute("aria-pressed", "true");
  await picture("menu-before");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator("[data-item]").first()).toBeVisible();
  await picture("menu-phone");
});

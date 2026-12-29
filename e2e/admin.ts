import type { Page } from "@playwright/test";

/** Signs out from the shell. On a phone the button is inside the menu. */
export async function signOut(page: Page) {
  const menu = page.getByRole("button", { name: "Open navigation" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
}

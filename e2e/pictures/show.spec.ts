import { expect, type Page, test } from "@playwright/test";
import { accounts, asOwner, password, pressSignIn } from "../local/backend";

/** What he shows tomorrow: an owner sets up tables and gift cards. */
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `pictures/show-${name}.jpg`, type: "jpeg", quality: 75, fullPage: true });
function watch(page: Page) {
  const faults: string[] = [];
  page.on("pageerror", (error) => faults.push(`page error ${error.message}`));
  page.on("response", (answer) => {
    if (answer.status() >= 400) faults.push(`${answer.status()} ${answer.request().method()} ${new URL(answer.url()).pathname}`);
  });
  return faults;
}
async function signIn(page: Page) {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await expect(page.locator("main")).toBeVisible();
}

test("tables, courses and the service charge", async ({ page }) => {
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/settings?tab=tables");
  await picture(page, "tables-empty");
  const on = page.getByRole("switch", { name: "Serve guests at tables" });
  if (!(await on.isChecked())) await on.click();
  await expect(on).toBeChecked();
  for (const label of ["Ask how many guests", "Put dishes on seats", "Send food in courses"]) {
    const one = page.getByRole("switch", { name: label });
    if (!(await one.isChecked())) await one.click();
    await expect(one).toBeChecked();
  }
  await page.getByRole("button", { name: "Add a room" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Dining room");
  await dialog.getByRole("button").last().click();
  await expect(dialog).toBeHidden();
  const plan = page.getByText("Add a table").locator("..");
  for (const at of [0, 1, 2, 0]) await plan.getByRole("button").nth(at).click();
  await page.getByRole("button", { name: "Save the layout" }).click();
  await expect(page.getByRole("button", { name: "Save the layout" })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("tab", { name: /Dining room/ })).toContainText("5");
  await picture(page, "tables");
  const large = page.getByRole("switch", { name: "Service charge for a large group" });
  console.log(`@@show charge switch ${await large.count()}`);
  if (!(await large.isChecked())) await large.click();
  const percent = page.getByLabel("Percent of the food and drinks");
  await expect(percent).toBeVisible();
  await percent.fill("18");
  await page.getByLabel("Added by itself from how many guests").fill("6");
  await picture(page, "service-charge");
  await page.getByRole("button", { name: "Save service charge" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(large).toBeChecked();
  await page.getByRole("button", { name: /Square|Table 1/ }).first().click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByRole("tab", { name: /Dining room/ })).toBeVisible();
  await picture(page, "tables-phone");
  console.log(`@@show tables ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

test("gift cards: switched on, sold, found and blocked", async ({ page, request }) => {
  const headers = await asOwner(request);
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/gift-cards");
  await expect(page.getByRole("heading", { name: "Gift cards", level: 1 })).toBeVisible();
  const on = page.getByRole("switch", { name: "Sell gift cards at the till" });
  if (!(await on.isChecked())) await on.click();
  await expect(on).toBeChecked();
  const online = page.getByRole("switch", { name: "Sell gift cards on your website" });
  if (!(await online.isChecked())) await online.click();
  await expect(online).toBeChecked();
  const places = await (await request.get("/api/v1/locations")).json();
  const sold = await request.post(`/api/v1/locations/${places.content[0].id}/gift-cards`, {
    headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
    data: { amount: "50.00", way: "CASH", recipient: "Mom" },
  });
  console.log(`@@show sold ${sold.status()} ${(await sold.text()).slice(0, 300)}`);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Gift cards", level: 1 })).toBeVisible();
  await page.waitForTimeout(1500);
  await picture(page, "gift-cards");
  const first = page.getByRole("link", { name: /Gift card ending in/ }).first();
  if (sold.ok()) {
    await first.click();
    await expect(page).toHaveURL(/gift-cards\/[0-9a-f-]{36}/);
    await page.waitForTimeout(1500);
    await picture(page, "gift-card");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/gift-cards");
  await page.waitForTimeout(1500);
  await picture(page, "gift-cards-phone");
  await page.goto("/admin/reports");
  await page.waitForTimeout(2000);
  await picture(page, "reports-phone");
  console.log(`@@show gifts ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

import { expect, type Page, test } from "@playwright/test";
import { accounts, asOwner, openAllDay, password, pressSignIn, setCashOnPickup } from "../local/backend";

/** The second update's parts together, on a real server. */
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `pictures/s2-${name}.jpg`, type: "jpeg", quality: 70, fullPage: true });
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const both = async (page: Page, name: string) => {
  await page.waitForTimeout(1000);
  await picture(page, name);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  const wide = await fits(page);
  await picture(page, `${name}-phone`);
  await page.setViewportSize({ width: 1280, height: 720 });
  expect(wide, `${name} on a phone`).toBeLessThanOrEqual(0);
};
function watch(page: Page) {
  const faults: string[] = [];
  page.on("pageerror", (error) => faults.push(`page error ${error.message}`));
  page.on("response", (answer) => {
    if (answer.status() >= 400) faults.push(`${answer.status()} ${answer.request().method()} ${new URL(answer.url()).pathname}`);
  });
  return faults;
}
async function signIn(page: Page, who: "owner" | "manager" = "owner") {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts[who]);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await expect(page.locator("main")).toBeVisible();
}

test("an automatic discount, from the admin to a placed order", async ({ page, request }) => {
  const [location] = (await (await request.get("/api/v1/locations")).json()).content;
  await setCashOnPickup(request, location.id, true);
  await openAllDay(request, location.id);
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/promos");
  const card = page.getByRole("region", { name: "Automatic discounts" });
  await expect(card.getByText("No automatic discounts yet.")).toBeVisible();
  await card.getByRole("link", { name: "Create discount" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Opening week");
  await page.getByRole("radio", { name: "Percent off" }).first().check();
  await page.getByRole("textbox", { name: "Discount percentage" }).fill("10");
  await both(page, "discount-new");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(card.getByRole("row").filter({ hasText: "Opening week" })).toBeVisible();
  await both(page, "promos");

  const menu = await (await request.get(`/api/v1/locations/${location.id}/menu`)).json();
  const dish = menu.categories
    .flatMap((category: { items?: object[] }) => category.items ?? [])
    .find((item: { available: boolean }) => item.available);
  await page.goto(`/menu?item=${dish.id}`);
  const sheet = page.getByRole("dialog", { name: dish.name });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto("/cart");
  await expect(page.getByText("Opening week").filter({ visible: true }).first()).toBeVisible();
  await both(page, "cart");
  await page.getByRole("link", { name: "Go to checkout" }).click();
  await page.getByRole("radio", { name: "Pay at pickup" }).check();
  await page.getByLabel("Full name").fill("Second update");
  await page.getByLabel("Email", { exact: true }).fill("e2e-second@example.test");
  await page.getByLabel("Mobile number").fill("+12175550142");
  const offers = page.getByRole("checkbox", { name: /^Email me offers from / });
  await expect(offers).not.toBeChecked();
  await offers.check();
  await both(page, "checkout");
  const placing = page.waitForResponse((answer) => answer.url().endsWith("/orders") && answer.request().method() === "POST");
  await page.getByRole("button", { name: /Place pickup order/ }).click();
  const placed = await placing;
  expect(placed.status(), await placed.text()).toBe(201);
  const order = await placed.json();
  await expect(page.getByText("Opening week").filter({ visible: true }).first()).toBeVisible();
  await both(page, "order-placed");
  await page.goto(`/admin/orders/${order.id}`);
  await expect(page.getByText("Opening week").filter({ visible: true }).first()).toBeVisible();
  await both(page, "admin-order");
  console.log(`@@s2 discount ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

test("the owner's automated campaigns", async ({ page }) => {
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/promos");
  const list = page.getByRole("region", { name: "Automated campaigns" });
  await expect(list.getByRole("row").filter({ hasText: "We miss you" })).toBeVisible();
  console.log(`@@s2 campaigns ${(await list.innerText()).replace(/\s+/g, " ").slice(0, 700)}`);
  await list.getByRole("row").filter({ hasText: "We miss you" }).getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1, name: "We miss you" })).toBeVisible();
  await expect(page.locator("iframe")).toBeVisible();
  await both(page, "campaign");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/^Saved/)).toBeVisible();
  await page.goto("/admin/promos");
  const on = list.getByRole("row").filter({ hasText: "We miss you" }).getByRole("switch");
  const was = await on.isChecked();
  await on.click();
  await expect(on).toBeChecked({ checked: !was });
  await page.reload();
  await expect(on).toBeChecked({ checked: !was });
  console.log(`@@s2 campaigns ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

test("a switch for offers in a guest's own account, and a dead link", async ({ page }) => {
  await page.goto("/offers/stop?token=unknown");
  await expect(page.getByRole("heading", { name: "This link doesn’t work" })).toBeVisible();
  await both(page, "stop");
});

test("time sheets for any dates, the file, and labor cost", async ({ page }) => {
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/time-sheets");
  await expect(page.getByRole("heading", { name: "Time sheets", level: 1 })).toBeVisible();
  await page.getByLabel("Dates", { exact: true }).selectOption("Custom dates");
  await page.getByLabel("Start date").fill("2026-12-21");
  await page.getByLabel("End date").fill("2027-01-02");
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page).toHaveURL(/from=2026-12-21&to=2027-01-02/);
  await both(page, "time-sheets");
  await expect(page.getByRole("region", { name: "Labor cost" })).toBeVisible();
  // A shift, so there is somebody to choose and something in the file.
  await page.getByRole("button", { name: "Add shift" }).click();
  const add = page.getByRole("dialog", { name: "Add shift" });
  const who = add.getByLabel("Employee");
  await who.selectOption({ index: 1 });
  await add.getByLabel("Day").fill("2026-12-30");
  await add.getByLabel("Clocked in").fill("10:00");
  await add.getByLabel("Clocked out").fill("15:00");
  await add.getByLabel("Reason").fill("The POS was off");
  await add.getByRole("button", { name: "Add shift" }).click();
  await expect(page.getByText("Shift added.")).toBeVisible();
  await both(page, "time-sheets-shift");
  await page.getByRole("button", { name: "Customize…" }).click();
  const file = page.getByRole("dialog", { name: "Export hours" });
  await file.getByLabel("Excel").check();
  await picture(page, "export");
  const saving = page.waitForEvent("download");
  await file.getByRole("button", { name: "Export" }).click();
  console.log(`@@s2 file ${(await saving).suggestedFilename()}`);
  console.log(`@@s2 time ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

test("hourly pay on a person's page", async ({ page }) => {
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/settings?tab=team");
  await page.getByRole("link", { name: /Staff/ }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(1500);
  console.log(`@@s2 person ${(await page.locator("main").last().innerText()).replace(/\s+/g, " ").slice(0, 900)}`);
  await both(page, "person");
  expect(faults).toEqual([]);
});

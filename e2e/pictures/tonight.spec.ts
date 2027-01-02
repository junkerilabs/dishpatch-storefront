import { expect, type Page, test } from "@playwright/test";
import { accounts, asOwner, password, pressSignIn } from "../local/backend";

/** Tonight's new parts on a real server. Takes the old words and the new. */
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `pictures/tn-${name}.jpg`, type: "jpeg", quality: 75, fullPage: true });
const phone = async (page: Page, name: string) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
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

test("the floor plan's room and table sizes stay after a save", async ({ page }) => {
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/settings?tab=tables");
  const on = page.getByRole("switch", { name: /Serve guests at tables|Table service/ });
  await expect(on).toBeVisible();
  if (!(await on.isChecked())) await on.click();
  await expect(on).toBeChecked();
  await page.getByRole("button", { name: /^Add (a )?room$/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Patio");
  await dialog.getByRole("button").last().click();
  await expect(dialog).toBeHidden();
  const add = page.getByText(/^Add (a )?table$/).locator("..");
  await add.getByRole("button").nth(0).click();
  await add.getByRole("button").nth(1).click();
  const sizes = async () =>
    (await page.getByText(/^\d+%$/).allInnerTexts()).join(" ");
  console.log(`@@tn sizes at first ${await sizes()}`);
  await page.getByRole("button", { name: "Make the room wider" }).click();
  await page.getByRole("button", { name: "Make the room wider" }).click();
  await page.getByRole("button", { name: "Make the room higher" }).click();
  await page.getByRole("button", { name: /^Table .*seats?$/ }).first().click();
  await page.getByRole("button", { name: "Make the table larger" }).click();
  await page.getByRole("button", { name: "Make the table larger" }).click();
  const before = await sizes();
  await picture(page, "sizes");
  const save = page.getByRole("button", { name: /^Save (the )?layout$/ });
  await save.click();
  await expect(save).toBeDisabled();
  await page.reload();
  await page.getByRole("tab", { name: /Patio/ }).click();
  await page.getByRole("button", { name: /^Table .*seats?$/ }).first().click();
  const after = await sizes();
  console.log(`@@tn sizes ${before} / ${after}`);
  expect(after).toBe(before);
  await picture(page, "sizes-saved");
  await phone(page, "sizes");
  console.log(`@@tn tables ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

test("payment methods, kept after a reload", async ({ page }) => {
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/settings?tab=ways-to-pay");
  const services = page.getByRole("list", { name: "Delivery services" });
  await expect(services.getByRole("switch")).toHaveCount(3);
  const doorDash = services.getByRole("switch", { name: /DoorDash/ });
  const was = await doorDash.isChecked();
  await doorDash.click();
  await expect(doorDash).toBeChecked({ checked: !was });
  await page.getByRole("button", { name: "Add payment method" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("House voucher");
  await page.keyboard.press("Enter");
  const voucher = page.getByRole("switch", { name: /Show House voucher on/ });
  await expect(voucher).toBeChecked();
  await picture(page, "payment-methods");
  await page.reload();
  await expect(voucher).toBeChecked();
  await expect(doorDash).toBeChecked({ checked: !was });
  await phone(page, "payment-methods");
  console.log(`@@tn methods ${(await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 500)}`);
  console.log(`@@tn methods ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

test("chilis on a choice, and a group archived and brought back", async ({ page, request }) => {
  const headers = await asOwner(request);
  const made = await request.post("/api/v1/menu/modifier-groups", {
    headers,
    data: { name: "Spice test", minChoices: 0, maxChoices: 1, choices: [{ name: "Mild" }, { name: "Hot" }] },
  });
  console.log(`@@tn group ${made.status()} ${(await made.text()).slice(0, 400)}`);
  expect(made.ok()).toBe(true);
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/menu");
  await page.getByRole("button", { name: /^(Every|All) locations?$/ }).click();
  await page.getByRole("button", { name: /^(Option groups|Modifiers)$/ }).click();
  const card = page.getByRole("region", { name: "Spice test", exact: true });
  const hot = card.getByRole("listitem").filter({ hasText: "Hot" });
  await expect(hot).toBeVisible();
  console.log(`@@tn hot at first ${(await hot.innerText()).replace(/\s+/g, " ")}`);
  await hot.getByRole("button", { name: /^Edit/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "2 chilis" }).check();
  await picture(page, "chilis");
  await dialog.getByRole("button", { name: /^Save (choice|modifier)$/ }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: /^(Option groups|Modifiers)$/ }).click();
  if (!(await card.isVisible().catch(() => false)))
    await page.getByRole("button", { name: /^(Every|All) locations?$/ }).click();
  await expect(hot).toContainText("2 chilis");
  await phone(page, "chilis");
  await card.getByRole("button", { name: /^Archive/ }).click();
  await dialog.getByRole("button", { name: /^Archive/ }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole("button", { name: "Archived", exact: true }).click();
  const gone = page.getByRole("region", { name: /^Archived (option groups|modifier sets)$/ });
  await expect(gone).toContainText("Spice test");
  await picture(page, "group-archived");
  await gone.getByRole("button", { name: /Spice test/ }).click();
  await page.getByRole("button", { name: /^(Option groups|Modifiers)$/ }).click();
  await expect(hot).toContainText("2 chilis");
  console.log(`@@tn chilis ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

test("a device to pair starts as a till", async ({ page }) => {
  await signIn(page, "manager");
  const faults = watch(page);
  await page.goto("/admin/settings?tab=devices");
  await page.getByRole("button", { name: /^(Pair a device|Create device code)$/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio", { name: /^(Till|POS)$/ })).toBeChecked();
  await picture(page, "pair");
  await dialog.getByLabel(/^(Name|Device name)$/).fill("Front counter");
  const sent = page.waitForRequest((one) => one.url().endsWith("/device-pairing-codes") && one.method() === "POST");
  await dialog.getByRole("button", { name: /^(Generate code|Create)$/ }).click();
  expect((await sent).postDataJSON()).toEqual({ name: "Front counter", kind: "TILL" });
  await expect(page.getByText(/^[2-9A-Z]{5}-[2-9A-Z]{5}$/)).toBeVisible();
  console.log(`@@tn pair ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

test("the restaurant's emails page opens, and its preview shows", async ({ page }) => {
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/settings?tab=emails");
  await page.waitForTimeout(2500);
  await picture(page, "emails");
  await phone(page, "emails");
  console.log(`@@tn emails ${(await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 400)}`);
  expect(faults).toEqual([]);
});

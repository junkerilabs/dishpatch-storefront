import { expect, type Page, test } from "@playwright/test";
import { accounts, asOwner, password, pressSignIn } from "../local/backend";

/** Everything new in round two, on a real server, as an owner. */
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `pictures/r2-${name}.jpg`, type: "jpeg", quality: 75, fullPage: true });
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
const both = async (page: Page, name: string) => {
  await page.waitForTimeout(1200);
  await picture(page, name);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (wide > 0) {
    const who = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .filter((one) => one.getBoundingClientRect().right > window.innerWidth + 1)
        .slice(0, 12)
        .map((one) => `${one.tagName}.${String(one.className).slice(0, 90)} "${(one.textContent ?? "").slice(0, 40)}" ${Math.round(one.getBoundingClientRect().right)}`),
    );
    console.log(`@@r2 ${name} is ${wide}px too wide on a phone: ${who.join("\n@@r2   ")}`);
  }
  await picture(page, `${name}-phone`);
  await page.setViewportSize({ width: 1280, height: 720 });
};

test("dashboard and past orders", async ({ page }) => {
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await both(page, "dashboard");
  await page.goto("/admin/orders");
  await both(page, "orders");
  await page.getByRole("button", { name: "Past" }).click();
  await expect(page).toHaveURL(/view=past/);
  await page.getByLabel("Date", { exact: true }).selectOption("30");
  await both(page, "past-orders");
  const links = page.getByRole("link", { name: /Open|order/i });
  console.log(`@@r2 past links ${await links.count()} ${(await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 600)}`);
  await page.getByLabel("Search past orders").fill("zzzz nobody");
  await page.waitForTimeout(1200);
  await picture(page, "past-orders-none");
  console.log(`@@r2 orders ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

test("several dishes sold out together, and back", async ({ page }) => {
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/menu");
  await both(page, "menu");
  await page.getByRole("button", { name: /^All items/ }).click();
  const boxes = page.getByRole("checkbox", { name: /^Select (?!all:)/ });
  await expect(boxes.first()).toBeVisible();
  const names = [await boxes.nth(0).getAttribute("aria-label"), await boxes.nth(1).getAttribute("aria-label")];
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  const bar = page.getByRole("region", { name: "Selected items" });
  await expect(bar).toContainText("2 selected");
  await both(page, "menu-chosen");
  await bar.getByRole("button", { name: "Sold out today" }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: /^Sold out/ }).click();
  const list = page.getByRole("region", { name: "Sold out", exact: true });
  const many = await list.getByRole("listitem").count();
  console.log(`@@r2 sold out ${many} ${names.join(" | ")}`);
  expect(many).toBeGreaterThanOrEqual(2);
  await both(page, "menu-sold-out");
  await page.getByRole("checkbox", { name: "Select all: Sold out" }).check();
  await bar.getByRole("button", { name: "In stock" }).click();
  await expect(page.getByText("Nothing is sold out.")).toBeVisible();
  console.log(`@@r2 menu ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

test("the kitchen switch, dishes taken off, tips and the chat address", async ({ page, request }) => {
  await asOwner(request);
  await signIn(page);
  const faults = watch(page);
  await page.goto("/admin/settings?tab=stations");
  const ready = page.getByRole("switch", { name: "Mark orders ready from the kitchen" });
  await expect(ready).toBeChecked();
  await both(page, "kitchen-switch");
  await ready.click();
  await expect(ready).not.toBeChecked();
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(ready).not.toBeChecked();
  await ready.click();
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(ready).toBeChecked();
  await page.goto("/admin/settings?tab=devices");
  await expect(page.getByRole("region", { name: "Removed items" })).toBeVisible();
  await both(page, "taken-off");
  await page.goto("/admin/time-sheets");
  await expect(page.getByRole("region", { name: "Time sheet settings" })).toContainText("Cash tips");
  await both(page, "time-sheets");
  for (const path of ["/admin/reports", "/admin/settings?tab=security", "/admin/payments", "/admin/account"]) {
    await page.goto(path);
    await both(page, path.replace(/\W+/g, "_"));
  }
  console.log(`@@r2 settings ${JSON.stringify(faults)}`);
  expect(faults).toEqual([]);
});

test("the links that open a restaurant's app", async ({ request }) => {
  for (const path of ["/.well-known/apple-app-site-association", "/.well-known/assetlinks.json"]) {
    const answer = await request.get(path);
    console.log(`@@r2 ${path} ${answer.status()} ${(await answer.text()).slice(0, 200)}`);
  }
});

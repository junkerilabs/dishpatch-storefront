import { mkdirSync } from "node:fs";
import { type Page, test } from "@playwright/test";

// Pictures of every admin page, before and after. Never merged.
const side = process.env.SIDE ?? "after";
const downtown = "00000000-0000-4000-8000-000000000009";
mkdirSync("pictures", { recursive: true });
test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});
const shot = async (page: Page, name: string) => {
  await page
    .waitForLoadState("networkidle", { timeout: 4000 })
    .catch(() => {});
  await page.waitForTimeout(700);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: `pictures/${side}-${test.info().project.name}-${name}.jpg`,
    type: "jpeg",
    quality: 72,
    fullPage: true,
    scale: "css",
  });
};
const signIn = async (page: Page, path: string) => {
  await page.goto(path);
  await page.getByLabel("Email").fill("owner@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("heading", { level: 1 }).first().waitFor();
};
const tabs = [
  "location",
  "delivery",
  "printers",
  "stations",
  "devices",
  "tables",
  "ways-to-pay",
  "emails",
  "fees",
  "plan",
  "team",
  "security",
];
for (const tab of tabs)
  test(`settings ${tab}`, async ({ page }) => {
    await signIn(page, `/admin/settings?location=${downtown}&tab=${tab}`);
    await shot(page, `settings-${tab}`);
    if (tab === "devices") {
      await page
        .getByRole("button", { name: /^(Pair a device|Create device code)$/ })
        .click();
      await shot(page, "pair");
    }
    if (tab === "emails") {
      for (const mode of ["Test", "On", "Test only", "Live", "List only"]) {
        const one = page
          .getByRole("group", { name: "DoorDash" })
          .getByRole("button", { name: mode, exact: true });
        if (await one.count()) {
          await one.click();
          await page.waitForTimeout(500);
          await shot(page, `settings-emails-${mode.replace(" ", "-")}`);
        }
      }
      await page
        .getByRole("switch", { name: /email.*guests|guests.*email/i })
        .first()
        .click();
      await shot(page, "settings-emails-off");
    }
  });
for (const [name, path] of [
  ["dashboard", "/admin"],
  ["orders", "/admin/orders"],
  ["kitchen", "/admin/orders/kitchen"],
  ["menu", "/admin/menu"],
  ["item-new", "/admin/menu/items/new"],
  ["promos", "/admin/promos"],
  ["program", "/admin/promos/program"],
  ["reward-new", "/admin/promos/rewards/new"],
  ["code-new", "/admin/promos/codes/new"],
  ["campaign-new", "/admin/promos/campaigns/new"],
  ["members", "/admin/promos/members"],
  ["gift-cards", "/admin/gift-cards"],
  ["payments", "/admin/payments"],
  ["reports", "/admin/reports"],
  ["customers", "/admin/customers"],
  ["reviews", "/admin/reviews"],
  ["website", "/admin/website"],
  ["time-sheets", "/admin/time-sheets"],
  ["location-new", "/admin/settings/locations/new"],
] as const)
  test(name, async ({ page }) => {
    await signIn(page, path);
    await shot(page, name);
  });
test("email orders on, then pair", async ({ page }) => {
  await signIn(page, `/admin/settings?location=${downtown}&tab=emails`);
  const group = page.getByRole("group", { name: "DoorDash" });
  await group.getByRole("button", { name: /^(Live|On)$/ }).click();
  await page.waitForTimeout(800);
  await page.goto(`/admin/settings?location=${downtown}&tab=devices`);
  await page
    .getByRole("button", { name: /^(Pair a device|Create device code)$/ })
    .click();
  await shot(page, "pair-email-orders");
});
test("integrations", async ({ page }) => {
  test.skip(side === "before");
  await signIn(page, `/admin/settings/integrations?location=${downtown}`);
  await shot(page, "integrations");
});
test("slow dish", async ({ page }) => {
  await signIn(page, "/admin/menu");
  await page
    .getByRole("button", { name: /^(Edit|Change) category/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText(/^(Takes longer|Longer)$/).click();
  await dialog.getByRole("radio", { name: "Blue" }).check({ force: true });
  await shot(page, "slow-dish");
});
for (const [name, tab] of [
  ["orders-past", "/admin/orders?view=past"],
  ["menu-groups", "/admin/menu?view=groups"],
] as const)
  test(name, async ({ page }) => {
    await signIn(page, tab);
    await shot(page, name);
  });
test("team person", async ({ page }) => {
  await signIn(page, `/admin/settings?location=${downtown}&tab=team`);
  await page.locator('a[href*="/settings/team/"]').nth(1).click();
  await page.waitForURL(/settings\/team\//);
  await shot(page, "team-person");
});
test("one order", async ({ page }) => {
  await signIn(page, "/admin/orders");
  await page.waitForTimeout(800);
  const link = page.locator('a[href*="/admin/orders/"]:not([href*="kitchen"])');
  await link.first().click();
  await page.waitForURL(/orders\/[0-9a-f-]{8,}/);
  await shot(page, "order");
});

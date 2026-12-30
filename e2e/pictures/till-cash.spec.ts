import { mkdirSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const mock = "http://localhost:4010";
const origin = "http://demo.localhost:3100";
mkdirSync("pictures", { recursive: true });

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
}

for (const width of [1280, 390])
  test(`till cash at ${width}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width, height: width < 700 ? 800 : 900 },
      isMobile: width < 700,
      hasTouch: width < 700,
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    const file = (name: string) => ({
      path: `pictures/${name}-${width}.jpg`,
      type: "jpeg" as const,
      quality: 80,
    });
    await page.request.post(`${mock}/test/reset`);
    const till = (back?: string) =>
      page.request.post(`${mock}/test/till-cash`, {
        data: { orderNumber: "A-102", back },
      });
    await till();
    await page.goto(`${origin}/admin/orders`);
    await page.getByLabel("Email").fill("owner@demo.example");
    await page.getByLabel("Password").fill("right");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
    await settle(page);
    await page.screenshot(file("orders"));
    await page
      .locator("[data-order]")
      .filter({ visible: true, hasText: "#A-102" })
      .getByRole("link", { name: "#A-102" })
      .click();
    await expect(page.getByText(/gives the cash back/)).toBeVisible();
    await settle(page);
    await page.screenshot({ ...file("order"), fullPage: true });
    await till("4.50");
    await page.reload();
    await expect(page.getByText(/An item was missing/)).toBeVisible();
    await settle(page);
    await page.screenshot({ ...file("order-partly-back"), fullPage: true });
    await page
      .getByRole("region", { name: "Refunds" })
      .screenshot(file("refunds-partly-back"));
    await till();
    await page.goto(`${origin}/admin/orders/kitchen`);
    await expect(page.getByText("Paid in cash at the till")).toBeVisible();
    await settle(page);
    await page.screenshot(file("kitchen"));
    await page.goto(`${origin}/admin/reports`);
    const ways = page.getByRole("region", { name: "Ways to pay" }).first();
    await expect(ways).toContainText("Cash at the till");
    await settle(page);
    await ways.screenshot(file("reports"));

    // The guest's own page.
    const guest = await (
      await browser.newContext({
        viewport: { width, height: 800 },
        isMobile: width < 700,
        deviceScaleFactor: 2,
      })
    ).newPage();
    await guest.goto(`${origin}/menu`);
    await guest.getByRole("link", { name: "Add Chicken momo" }).click();
    const sheet = guest.getByRole("dialog", { name: "Chicken momo" });
    await sheet.getByRole("button", { name: /Add to order/ }).click();
    await expect(sheet).toBeHidden();
    await guest.goto(`${origin}/checkout`);
    await guest.getByLabel("Full name").fill("Asha Rai");
    await guest.getByLabel("Email").fill("asha@example.test");
    await guest.getByLabel("Mobile number").fill("+12175550123");
    await guest.getByRole("button", { name: /Place pickup order/ }).click();
    await expect(guest).toHaveURL(/token=link-200$/);
    const change = (data: object) =>
      guest.request.post(`${mock}/test/guest-order`, { data });
    await change({
      status: "PREPARING",
      payment: "PAID",
      paymentMethod: "CASH_AT_TILL",
    });
    await expect(guest.getByText("Paid in cash", { exact: true })).toBeVisible({
      timeout: 12_000,
    });
    await settle(guest);
    await guest.screenshot({ ...file("guest-paid"), fullPage: true });
    await change({
      status: "CANCELLED",
      payment: "REFUNDED",
      refunded: "13.50",
    });
    await expect(guest.getByRole("region", { name: "Refunded" })).toBeVisible({
      timeout: 12_000,
    });
    await settle(guest);
    await guest.screenshot({ ...file("guest-cancelled"), fullPage: true });
  });

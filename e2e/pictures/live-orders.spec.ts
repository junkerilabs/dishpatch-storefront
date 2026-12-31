import { mkdirSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const origin = "http://demo.localhost:3100";
const mock = "http://localhost:4010/test";
mkdirSync("pictures", { recursive: true });

const sizes = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "tablet", width: 1024, height: 768 },
  { name: "phone", width: 390, height: 800 },
];
for (const { name, width, height } of sizes)
  test(`live orders, ${name}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: width < 700,
      hasTouch: width < 700,
      deviceScaleFactor: 2,
    });
    const page: Page = await context.newPage();
    const path = name === "tablet" ? "/admin/orders/kitchen" : "/admin/orders";
    const shot = async (state: string) => {
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      await page.screenshot({
        path: `pictures/${state}-${name}.jpg`,
        type: "jpeg",
        quality: 82,
      });
    };
    await page.request.post(`${mock}/reset`);
    await page.goto(`${origin}${path}`);
    await page.getByLabel("Email").fill("owner@demo.example");
    await page.getByLabel("Password").fill("right");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Live", { exact: true })).toBeVisible();
    await shot("live");
    await page.request.post(`${mock}/order-events`, {
      data: { how: "blocked" },
    });
    await expect(page.getByText("Updates every 5 seconds")).toBeVisible();
    await shot("asking");
  });

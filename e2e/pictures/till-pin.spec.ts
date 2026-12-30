import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

const origin = "http://demo.localhost:3100";
mkdirSync("pictures", { recursive: true });

for (const width of [1280, 390])
  test(`till PIN at ${width}`, async ({ browser }) => {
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
      quality: 82,
    });
    await page.request.post("http://localhost:4010/test/reset");
    await page.goto(`${origin}/admin/settings?tab=security`);
    await page.getByLabel("Email").fill("owner@demo.example");
    await page.getByLabel("Password").fill("right");
    await page.getByRole("button", { name: "Sign in" }).click();
    const form = page.getByRole("form", { name: "Your till PIN" });
    await expect(form).toBeVisible();
    const settle = async () => {
      await page.waitForLoadState("networkidle").catch(() => undefined);
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
    };
    const show = async (name: string) => {
      await form.evaluate((one) => one.scrollIntoView({ block: "center" }));
      await settle();
      await page.screenshot(file(name));
    };
    const type = async (pin: string, again = pin) => {
      await form.getByLabel("New PIN", { exact: true }).fill(pin);
      await form.getByLabel("New PIN again").fill(again);
    };
    await settle();
    await page.screenshot({ ...file("page"), fullPage: true });
    await type("4071");
    await show("typed");
    await type("1234");
    await form.getByRole("button", { name: "Save PIN" }).click();
    await expect(form).toContainText("can’t be used");
    await show("refused");
    await type("4071");
    await form.getByRole("button", { name: "Save PIN" }).click();
    await expect(form).toContainText("PIN saved.");
    await show("saved");
  });

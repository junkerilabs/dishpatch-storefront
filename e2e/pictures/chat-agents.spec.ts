import { mkdirSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const origin = "http://demo.localhost:3100";
mkdirSync("pictures", { recursive: true });
const query = `?${new URLSearchParams({ response_type: "code", client_id: "ChatGPT", redirect_uri: "https://chatgpt.com/callback", state: "x" })}`;

for (const { name, width, height } of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone", width: 390, height: 844 },
])
  test(`chat agents, ${name}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: width < 700,
      hasTouch: width < 700,
      deviceScaleFactor: 2,
    });
    const page: Page = await context.newPage();
    const shot = async (state: string, card = false) => {
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
      const at = {
        path: `pictures/${state}-${name}.jpg`,
        type: "jpeg",
        quality: 82,
      } as const;
      // A bar that stays in view would lie over the card.
      await page.addStyleTag({
        content: "header, nav { position: static !important }",
      });
      if (card)
        await page.getByRole("region", { name: "Chat agents" }).screenshot(at);
      else await page.screenshot({ ...at, fullPage: true });
    };
    await page.route("https://chatgpt.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<h1>Back</h1>" }),
    );
    await page.request.post("http://localhost:4010/test/reset");
    await page.goto(`${origin}/admin/settings?tab=security`);
    await page.getByLabel("Email").fill("owner@demo.example");
    await page.getByLabel("Password").fill("right");
    await page.getByRole("button", { name: "Sign in" }).click();
    const chat = page.getByRole("switch", { name: "Chat agents" });
    await expect(chat).toBeVisible();
    await shot("off", true);
    await chat.click();
    await expect(page.getByText("No chat agent is connected.")).toBeVisible();
    await page.goto(`http://pay.localhost:3100/connect${query}`);
    await expect(page.getByLabel("Your restaurant’s website")).toBeVisible();
    await shot("which");
    await page.goto(`${origin}/admin/connect${query}`);
    await expect(page.getByRole("button", { name: "Don’t allow" })).toBeVisible();
    await shot("approve");
    await page.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Back" })).toBeVisible();
    await page.goto(`${origin}/admin/settings?tab=security`);
    await expect(page.getByRole("button", { name: /^Disconnect/ })).toBeVisible();
    await shot("on", true);
    await shot("security");
  });

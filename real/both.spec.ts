// @ts-nocheck
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
const site = "https://momo-staging.ozonerestro.com.np", look = process.env.LOOK ?? "light";
mkdirSync("real-out", { recursive: true });
test("look", async ({ page }, info) => {
  const n = `real-out/${look} ${info.project.name}`;
  await page.goto(`${site}/menu`);
  await page.getByRole("link", { name: "Add Pad see ew" }).click();
  const sheet = page.getByRole("dialog", { name: "Pad see ew" });
  await sheet.getByRole("button", { name: /Add to order/ }).click(); await expect(sheet).toBeHidden();
  await page.goto(`${site}/checkout`);
  await page.getByText("or pay another way").waitFor({ timeout: 20000 }).catch(() => console.log("SAY no wallets"));
  await page.waitForTimeout(4000);
  const box = page.getByRole("region", { name: "Payment" });
  await box.evaluate((b) => b.scrollIntoView({ block: "start" })); await page.waitForTimeout(800);
  await box.screenshot({ path: `${n} box.png` }); await page.screenshot({ path: `${n} view.png` });
  for (const f of page.frames()) {
    const t = await f.evaluate(() => [...document.querySelectorAll("button,[role=button],apple-pay-button")].map((b) => { const r = b.getBoundingClientRect(); return `${b.getAttribute("aria-label") ?? b.tagName} ${r.width}x${r.height}@${r.x},${r.y}`; })).catch(() => []);
    if (/stripe/.test(f.url()) && t.length) console.log(`SAY ${look} ${info.project.name}`, f.url().split("?")[0].split("#")[0].slice(-50), JSON.stringify(t));
  }
  for (const f of page.frames()) if (/ApplePay|GooglePay/.test(f.url())) { const el = await f.frameElement(); console.log("SAY at", look, info.project.name, /Apple/.test(f.url()) ? "apple" : "google", JSON.stringify(await el.boundingBox())); }
  console.log("SAY fields", look, info.project.name, JSON.stringify(await page.locator("iframe").evaluateAll((a) => a.map((x) => [x.title, Math.round(x.getBoundingClientRect().height)]).filter(([t]) => /payment input/i.test(t)))));
});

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
  if (info.project.name !== "computer" && info.project.name !== "phone") return;
  const tries = { plain: {}, grid: { gridColumnSpacing: "24px" }, tab: { tabSpacing: "24px" }, unit: { spacingUnit: "8px" }, picker: { pickerItemSpacing: "24px" } };
  const started = await page.evaluate(async (tries) => {
    const say: string[] = [];
    const html = document.documentElement.innerHTML;
    const key = /pk_(?:test|live)_[A-Za-z0-9]+/.exec(html)?.[0], stripeAccount = /acct_[A-Za-z0-9]+/.exec(html)?.[0];
    document.body.innerHTML = '<main id="t" style="width:330px;padding:10px"></main>';
    const t = document.getElementById("t")!;
    const opts = (only) => ({ buttonHeight: 52, buttonType: { applePay: "plain", googlePay: "plain" }, layout: { maxColumns: 2, maxRows: 0, overflow: "never" }, paymentMethodOrder: ["apple_pay", "google_pay"], paymentMethods: { applePay: only === "google" ? "never" : "always", googlePay: only === "apple" ? "never" : "always", amazonPay: "never", klarna: "never", link: "never", paypal: "never" } });
    const group = (variables) => window.Stripe(key, { stripeAccount }).elements({ mode: "payment", amount: 1391, currency: "usd", allowedPaymentMethodTypes: ["card"], appearance: { variables } });
    for (const [name, variables] of Object.entries(tries)) {
      const d = document.createElement("div"); d.id = name; d.style.marginBottom = "20px"; t.append(d);
      try { const e = group(variables).create("expressCheckout", opts()); e.on("loaderror", (x) => console.log("SAY loaderror", name, JSON.stringify(x))); e.mount(d); } catch (e) { say.push(name + " " + e); }
    }
    const d = document.createElement("div"); d.id = "two"; d.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:12px"; d.innerHTML = "<div></div><div></div>"; t.append(d);
    try { const g = group({}); g.create("expressCheckout", opts("apple")).mount(d.children[0]); g.create("expressCheckout", opts("google")).mount(d.children[1]); } catch (e) { say.push("two " + e); }
    return [Boolean(key), Boolean(stripeAccount), ...say];
  }, tries);
  console.log("SAY tries", JSON.stringify(started));
  await page.waitForTimeout(9000);
  await page.screenshot({ path: `${n} tries.png` });
  for (const f of page.frames()) if (/ApplePay|GooglePay/.test(f.url())) { const el = await f.frameElement(); const b = await el.boundingBox(); console.log("SAY at", look, info.project.name, /Apple/.test(f.url()) ? "apple" : "google", JSON.stringify(b)); }
});

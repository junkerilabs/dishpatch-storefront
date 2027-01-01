// @ts-nocheck
import { mkdirSync } from "node:fs";
import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";
const site = "https://momo-staging.ozonerestro.com.np", look = process.env.LOOK ?? "light";
mkdirSync("real-out/both", { recursive: true });
for (const only of ["google", "apple"]) test(`press ${only}`, async ({ page, context }, info) => {
  const n = `real-out/both/${look} ${info.project.name}`, say = (...a: unknown[]) => console.log(`SAY ${look} ${info.project.name}`, ...a);
  page.on("console", (m) => { if (/policy|refused|violat|stripe|payment|blocked|not allowed/i.test(m.text())) say("console", m.type(), m.text().slice(0, 300)); });
  await context.addInitScript(() => { const o = window.open; window.open = function (...a) { console.log("payment window.open", String(a[0]).slice(0, 90)); return o.apply(window, a as never); }; const P = window.PaymentRequest; if (P) { const s = P.prototype.show; P.prototype.show = function (...a) { console.log("payment request.show", location.host); return s.apply(this, a as never).catch((e) => { console.log("payment show failed", String(e)); throw e; }); }; } });
  page.on("pageerror", (e) => say("pageerror", String(e).slice(0, 200)));
  await page.goto(`${site}/menu`);
  await page.getByRole("link", { name: "Add Pad see ew" }).click();
  const sheet = page.getByRole("dialog", { name: "Pad see ew" });
  await sheet.getByRole("button", { name: /Add to order/ }).click(); await expect(sheet).toBeHidden();
  await page.goto(`${site}/checkout`);
  await page.getByLabel("Full name").fill("Asha Rai"); await page.getByLabel("Email").fill("asha@example.test"); await page.getByLabel("Mobile number").fill("(217) 555-0123");
  const line = page.getByText("or pay another way"); await line.waitFor({ timeout: 20000 }).catch(() => say("no wallets"));
  await page.waitForTimeout(3500);
  const box = page.getByRole("region", { name: "Payment" }); await box.evaluate((b) => b.scrollIntoView({ block: "start" })); await page.waitForTimeout(800);
  await box.screenshot({ path: `${n} 1 box.png` }); await page.screenshot({ path: `${n} 2 view.png` });
  const ece = page.frames().filter((f) => /express-checkout/.test(f.url()));
  for (const f of page.frames()) { const t = await f.evaluate(() => [...document.querySelectorAll("button,[role=button]")].map((b) => `${b.getAttribute("aria-label") ?? b.textContent?.trim().slice(0, 40)} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}@${Math.round(b.getBoundingClientRect().x)},${Math.round(b.getBoundingClientRect().y)}`)).catch(() => []); if (/stripe/.test(f.url()) && t.length) say("frame", f.url().split("?")[0].split("#")[0].slice(-70), JSON.stringify(t)); }
  say("ece frames", ece.length, "link/klarna words", await page.getByText(/klarna|cash app/i).count());
  say("toolbar", page.frames().filter((f) => /easel|developer/.test(f.url())).length);
  say("iframe allow", JSON.stringify(await page.locator("iframe").evaluateAll((a) => a.map((i) => [i.title, i.getAttribute("allow")]))));
  for (const which of [only]) {
    let hit: { f: typeof page.frames extends () => (infer T)[] ? T : never } | undefined;
    for (const f of page.frames().filter((x) => /stripe|google/.test(x.url()))) { const b = f.getByRole("button", { name: which === "google" ? /google|gpay/i : /apple/i }).first(); if (await b.isVisible().catch(() => false)) { hit = { f } as never; 
      const pop = context.waitForEvent("page", { timeout: 9000 }).catch(() => undefined);
      await b.click({ timeout: 5000 }).catch((e) => say(which, "click", String(e).slice(0, 200)));
      const p = await pop; await page.waitForTimeout(3500);
      say(which, "popup", p ? p.url().split("?")[0].slice(0, 120) : "none", "pages", context.pages().length);
      if (p) { await p.waitForTimeout(2500).catch(() => undefined); say(which, "popup now", p.url().split("?")[0].slice(0, 120)); await p.screenshot({ path: `${n} ${which} popup.png` }).catch((e) => say("popshot", String(e).slice(0, 100))); }
      try { execSync(`scrot -o "${n} ${which} screen.png"`); } catch (e) { say("scrot", String(e).slice(0, 200)); }
      say(which, "page says", JSON.stringify(await page.locator("[role=status],[role=alert],[aria-invalid=true]").evaluateAll((a) => a.map((x) => x.textContent || x.getAttribute("name")).filter(Boolean))), "focus", await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)));
      say(which, "frames", page.frames().map((x) => x.url().split("?")[0].split("#")[0].slice(0, 90)).filter((u) => /apple|google/.test(u)).join(" | ") || "-");
      if (p) await p.close().catch(() => undefined); await page.keyboard.press("Escape"); await page.waitForTimeout(1000); break; } }
    if (!hit) say(which, "button not found");
  }
  const placed = await (await fetch("http://localhost:4010/test/orders-placed")).json(); say("orders", placed.count);
});

// @ts-nocheck
import { mkdirSync } from "node:fs";
import { test } from "@playwright/test";
const host = "https://momo-staging.ozonerestro.com.np"; mkdirSync("real-out/matrix", { recursive: true });
const pm = { applePay: "always", googlePay: "always", amazonPay: "never", klarna: "never", link: "never", paypal: "never" };
const full = { buttonHeight: 52, buttonTheme: { applePay: "black", googlePay: "black" }, layout: { maxColumns: 2, maxRows: 2, overflow: "never" }, paymentMethodOrder: ["apple_pay", "google_pay"], paymentMethods: pm };
const without = (k) => { const o = { ...full }; delete o[k]; return o; };
const tries = { plain: { paymentMethods: pm }, full, "no layout": without("layout"), "no order": without("paymentMethodOrder"), "no height": without("buttonHeight"), "no theme": without("buttonTheme"), "rows 1": { ...full, layout: { maxColumns: 2, maxRows: 1, overflow: "never" } }, "rows 0": { ...full, layout: { maxColumns: 2, maxRows: 0, overflow: "never" } }, "overflow auto": { ...full, layout: { maxColumns: 2, maxRows: 2, overflow: "auto" } } };
test("matrix", async ({ page }, info) => {
  const api = `${host}/api/v1/locations`; const list = await (await fetch(api)).json(); const one = await (await fetch(`${api}/${(list.content ?? list)[0].id}`)).json();
  page.on("console", (m) => { if (!/hcaptcha|preload/i.test(m.text())) console.log(`SAY ${info.project.name} console ${m.type()} ${m.text().slice(0, 260)}`); });
  await page.goto(`${host}/checkout`); await page.addScriptTag({ url: "https://js.stripe.com/endive/stripe.js" }).catch((e) => console.log(`SAY script ${e}`));
  for (const [name, options] of Object.entries(tries)) for (const form of name === "full" || name === "plain" ? [false, true] : [false]) {
    const r = await page.evaluate(async ({ key, account, options, form }) => {
      document.body.innerHTML = '<div style="padding:20px;background:#fff"><div id="w"></div><div id="p"></div></div>';
      const s = window.Stripe(key, { stripeAccount: account, developerTools: { assistant: { enabled: false } } });
      const els = s.elements({ mode: "payment", amount: 1350, currency: "usd", allowedPaymentMethodTypes: ["card"] });
      const el = els.create("expressCheckout", options); if (form) els.create("payment", { layout: { type: "tabs", defaultCollapsed: false }, wallets: { applePay: "never", googlePay: "never", link: "never" } }).mount("#p");
      return await new Promise((d) => { el.on("ready", (e) => d(e.availablePaymentMethods ?? "none")); el.on("loaderror", (e) => d(`error ${e.error?.message}`)); el.mount("#w"); setTimeout(() => d("no answer"), 12000); });
    }, { key: one.cardPayment.publishableKey, account: one.cardPayment.stripeAccount, options, form }).catch((e) => `failed ${String(e).slice(0, 200)}`);
    console.log(`SAY ${info.project.name} [${name}${form ? " + form" : ""}] ${JSON.stringify(r)}`);
    await page.waitForTimeout(1200); if (name === "full" || name === "plain") await page.screenshot({ path: `real-out/matrix/${info.project.name} ${name}${form ? " form" : ""}.png`, clip: { x: 0, y: 0, width: Math.min(700, page.viewportSize().width), height: 180 } });
  }
});

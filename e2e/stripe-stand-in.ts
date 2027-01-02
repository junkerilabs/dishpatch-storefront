import type { Page } from "@playwright/test";

/**
 * Stands in for Stripe's script, which needs a real Stripe account. It shows
 * one field in place of Stripe's card fields: what is typed there becomes
 * the confirmation token ("ok" gives ctoken_ok), and the mock backend answers
 * by that token. It records the key and account the page started Stripe with,
 * the options its fields were made with, each update to them, and the options
 * of the card form ("payment") and of the wallets' buttons
 * ("expressCheckout"). The wallets' buttons are as far apart and in the colour
 * the page asks Stripe for, but plain: Stripe draws the real ones, with Apple's
 * and Google's own marks, which are not for anyone else to draw. They open no wallet: once the page lets
 * one open, "Pay with the wallet" and "Close the wallet" stand in for it.
 */
const script = `
window.__stripeStartedWith = [];
window.__elementsOptions = [];
window.__elementsUpdates = [];
window.__formOptions = {};
window.Stripe = (key, options) => {
  let look = {};
  window.__stripeStartedWith.push({ key, ...options });
  const element = (type, options) => {
    window.__formOptions[type] = options;
    const handlers = {};
    const self = {
      mount(node) {
        if (type === "payment")
          node.innerHTML =
            '<label>Card number <input name="card" autocomplete="off" style="font-size:16px;min-height:44px"></label>';
        const wallets = type === "expressCheckout"
          ? options.paymentMethodOrder.filter((one) => options.paymentMethods[
              one === "apple_pay" ? "applePay" : "googlePay"] === "always")
          : [];
        const tell = (name, event) => (handlers[name] ?? []).forEach((h) => h(event));
        node.style.cssText += "display:flex;gap:" + 2 * parseFloat(look.spacingUnit ?? "4") + "px";
        for (const wallet of wallets) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = wallet === "apple_pay" ? "Apple Pay" : "Google Pay";
          const white = options.buttonTheme?.[wallet === "apple_pay" ? "applePay" : "googlePay"] === "white";
          button.style.cssText = "flex:1;height:" + (options.buttonHeight ?? 44) + "px;border-radius:" + (look.borderRadius ?? "0") +
            (white ? ";background:#fff;color:#000" : ";background:#000;color:#fff");
          button.onclick = () => tell("click", {
            expressPaymentType: wallet,
            reject() { (window.__walletsRefused ??= []).push(wallet); },
            resolve() {
              const sheet = document.createElement("div");
              const act = (words, then) => {
                const one = document.createElement("button");
                one.type = "button";
                one.textContent = words;
                one.onclick = () => { sheet.remove(); then(); };
                sheet.append(one);
              };
              act("Pay with the wallet", () => {
                window.__walletPays = true;
                tell("confirm", {
                  expressPaymentType: wallet,
                  paymentFailed(why) { window.__walletFailed = why; },
                });
              });
              act("Close the wallet", () => tell("cancel", {}));
              document.body.append(sheet);
            },
          });
          node.append(button);
        }
        setTimeout(() => tell("ready", wallets.length
          ? { availablePaymentMethods: { applePay: true, googlePay: true } }
          : {}), 0);
      },
      on(name, handler) { (handlers[name] ??= []).push(handler); return self; },
      off() { return self; },
      once() { return self; },
      update() {}, destroy() {}, unmount() {}, blur() {}, clear() {}, focus() {},
    };
    return self;
  };
  const elements = {
    create: element,
    getElement: () => null,
    update(options) { window.__elementsUpdates.push(options); },
    fetchUpdates: async () => ({}),
    submit: async () => ({}),
    on() {}, off() {},
  };
  return {
    elements: (options) => {
      // Stripe's own look is left out: it is not what these tests read.
      const { appearance, ...kept } = options ?? {};
      look = appearance?.variables ?? {};
      window.__elementsOptions.push(kept);
      return elements;
    },
    registerAppInfo() {},
    createToken() {},
    createPaymentMethod() {},
    confirmCardPayment() {},
    _registerWrapper() {},
    async createConfirmationToken(asked) {
      window.__tokenParams = asked?.params;
      const typed = window.__walletPays
        ? "ok"
        : document.querySelector("input[name=card]").value.trim();
      return typed
        ? { confirmationToken: { id: "ctoken_" + typed } }
        : { error: { message: "Your card number is incomplete." } };
    },
    async confirmSetup(asked) {
      window.__setupParams = asked.confirmParams;
      const typed = document.querySelector("input[name=card]").value.trim();
      return typed
        ? { setupIntent: { status: "succeeded" } }
        : { error: { message: "Your card number is incomplete." } };
    },
    async handleNextAction({ clientSecret }) {
      window.__bankCheckFor = clientSecret;
      return { paymentIntent: { status: "succeeded" } };
    },
  };
};
window.Stripe.version = "endive";`;

/** Serves the stand-in, and counts how often Stripe's script was asked for. */
export async function standInForStripe(page: Page) {
  const asked: string[] = [];
  await page.route("https://js.stripe.com/**", (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: "text/javascript", body: script });
  });
  return asked;
}

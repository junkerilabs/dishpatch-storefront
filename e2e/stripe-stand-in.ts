import type { Page } from "@playwright/test";

/**
 * Stands in for Stripe's script, which needs a real Stripe account. It shows
 * one field in place of Stripe's card fields: what is typed there becomes
 * the confirmation token ("ok" gives ctoken_ok), and the mock backend answers
 * by that token. It records the key and account the page started Stripe with,
 * the options its fields were made with, each update to them, and the options
 * of the card form ("payment") and of the wallets' buttons
 * ("expressCheckout").
 */
const script = `
window.__stripeStartedWith = [];
window.__elementsOptions = [];
window.__elementsUpdates = [];
window.__formOptions = {};
window.Stripe = (key, options) => {
  window.__stripeStartedWith.push({ key, ...options });
  const element = (type, options) => {
    window.__formOptions[type] = options;
    const handlers = {};
    const self = {
      mount(node) {
        if (type === "payment")
          node.innerHTML =
            '<label>Card number <input name="card" autocomplete="off" style="font-size:16px;min-height:44px"></label>';
        setTimeout(() => (handlers.ready ?? []).forEach((h) => h({})), 0);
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
      const typed = document.querySelector("input[name=card]").value.trim();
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

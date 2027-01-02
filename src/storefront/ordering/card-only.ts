import type {
  StripeConstructorOptions,
  StripeExpressCheckoutElementOptions,
  StripePaymentElementOptions,
} from "@stripe/stripe-js";

/**
 * What a guest can pay with online: a card, or a card in Apple Pay or Google
 * Pay, which Stripe counts as cards. With this list Stripe no longer reads
 * the payment methods switched on in the restaurant's own Dashboard, so
 * nothing switched on there shows up at checkout.
 */
export const cardTypes = ["card"];

/**
 * With test keys Stripe lays its own developer tab over the page. Guests and
 * owners trying a test website have no use for it.
 */
export const stripeTools: StripeConstructorOptions["developerTools"] = {
  assistant: { enabled: false },
};

/**
 * The card's own fields. Stripe offers Link inside a form for cards alone
 * too, so it is switched off by name. Apple Pay and Google Pay have their
 * buttons above the form, and are not repeated in it. Stripe's own layout
 * may draw "Card" as a closed row to press first; as a tab, the one way to
 * pay is open from the start.
 */
export const cardFieldsOptions: StripePaymentElementOptions = {
  layout: { type: "tabs", defaultCollapsed: false },
  wallets: { applePay: "never", googlePay: "never", link: "never" },
};

/**
 * The buttons above the form: Apple Pay, then Google Pay, side by side as on
 * the boards, and no other. Left to itself Stripe shows one only to a guest
 * who has set it up; "always" shows both wherever the browser can run them,
 * and a guest who has not signs in first. No browser on Android runs Apple
 * Pay. Stripe's black buttons would be lost on a dark theme, so there they
 * are white.
 *
 * @param near an element of the page, for the theme it stands in
 */
export function walletButtons(
  near: Element | null,
): StripeExpressCheckoutElementOptions {
  const color =
    near && getComputedStyle(near).colorScheme === "dark" ? "white" : "black";
  return {
    buttonHeight: 52,
    buttonTheme: { applePay: color, googlePay: color },
    // The marks alone: with words the two do not fit beside each other on a phone.
    buttonType: { applePay: "plain", googlePay: "plain" },
    // No limit on rows: with one, and no overflow menu, Stripe draws nothing.
    layout: { maxColumns: 2, maxRows: 0, overflow: "never" },
    paymentMethodOrder: ["apple_pay", "google_pay"],
    paymentMethods: {
      applePay: "always",
      googlePay: "always",
      amazonPay: "never",
      klarna: "never",
      link: "never",
      paypal: "never",
    },
  };
}

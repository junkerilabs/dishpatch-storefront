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

/** The buttons above the form: Apple Pay and Google Pay, and no other. */
export const walletButtonsOptions: StripeExpressCheckoutElementOptions = {
  paymentMethods: {
    amazonPay: "never",
    klarna: "never",
    link: "never",
    paypal: "never",
  },
};

import type {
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
 * The card's own fields. Stripe offers Link inside a form for cards alone
 * too, so it is switched off by name. Apple Pay and Google Pay have their
 * buttons above the form, and are not repeated in it.
 */
export const cardFieldsOptions: StripePaymentElementOptions = {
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

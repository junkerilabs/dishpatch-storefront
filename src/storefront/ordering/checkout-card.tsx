"use client";

import {
  ExpressCheckoutElement,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import type {
  Stripe,
  StripeElements,
  StripeExpressCheckoutElementClickEvent,
  StripeExpressCheckoutElementConfirmEvent,
} from "@stripe/stripe-js";
import { Lock } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";
import { cardFieldsOptions, walletButtonsOptions } from "./card-only";

/** Stripe and its fields, for the code that places the order. */
export type CardTools = {
  stripe: Stripe | null;
  elements: StripeElements | null;
};

/** Hands Stripe and its fields up to checkout, which sits above them. */
export function CardBridge({ into }: { into: RefObject<CardTools> }) {
  const stripe = useStripe();
  const elements = useElements();
  useEffect(() => {
    into.current = { stripe, elements };
  }, [into, stripe, elements]);
  return null;
}

/**
 * Makes a confirmation token from what the guest entered in Stripe's fields.
 * The card's details stay with Stripe: only the token's id comes back.
 */
export async function cardToken(
  { stripe, elements }: CardTools,
  returnUrl: string,
): Promise<{ token: string } | { problem: string }> {
  if (!stripe || !elements)
    return {
      problem: "The card form is still loading. Please try again in a moment.",
    };
  const { error: invalid } = await elements.submit();
  if (invalid)
    return { problem: invalid.message ?? "Please check your card details." };
  const { error, confirmationToken } = await stripe.createConfirmationToken({
    elements,
    params: { return_url: returnUrl },
  });
  if (error || !confirmationToken)
    return {
      problem:
        error?.message ?? "We could not read the card. Please try again.",
    };
  return { token: confirmationToken.id };
}

/**
 * Apple Pay and Google Pay, where the device and the domain allow them, with
 * the line that sets them apart from the other ways to pay. Where neither is
 * there, nothing shows.
 */
export function Wallets({
  onClick,
  onConfirm,
}: {
  onClick: (event: StripeExpressCheckoutElementClickEvent) => void;
  onConfirm: (event: StripeExpressCheckoutElementConfirmEvent) => void;
}) {
  const [any, setAny] = useState(false);
  return (
    <>
      <ExpressCheckoutElement
        options={walletButtonsOptions}
        onReady={({ availablePaymentMethods }) =>
          setAny(
            Object.values(availablePaymentMethods ?? {}).some((one) => one),
          )
        }
        onClick={onClick}
        onConfirm={onConfirm}
      />
      {any && (
        <p className="m-0 flex items-center gap-3 text-[14px] text-quiet">
          <span aria-hidden="true" className="h-px flex-1 bg-line" />
          or pay another way
          <span aria-hidden="true" className="h-px flex-1 bg-line" />
        </p>
      )}
    </>
  );
}

/** Stripe's card fields, under the card choice. */
export function CardFields({ problem }: { problem: string | undefined }) {
  return (
    <div className="mt-3.5 grid gap-3 border-line border-t pt-3.5">
      <PaymentElement options={cardFieldsOptions} />
      {problem && (
        <p
          role="alert"
          className="m-0 font-semibold text-[14px] text-destructive"
        >
          {problem}
        </p>
      )}
      <p className="m-0 flex gap-2 text-[14px] text-quiet">
        <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          Card details go straight to our payment provider. This site never sees
          or stores them.
        </span>
      </p>
    </div>
  );
}

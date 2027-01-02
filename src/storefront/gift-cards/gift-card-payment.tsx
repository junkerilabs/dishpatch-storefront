"use client";

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
// The "pure" entry adds Stripe's script only when loadStripe is called, so
// the script loads for a payment and on no other page.
import { loadStripe } from "@stripe/stripe-js/pure";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { GiftCardPaymentResponse } from "@/api/generated/model";
import { formatMoney } from "@/lib/money";
import { appearanceFrom } from "@/storefront/ordering/card-look";
import { nothingCharged } from "@/storefront/ordering/payment-rules";

/** Takes the payment for a gift card, in Stripe's own fields. */
export function GiftCardPayment({
  payment,
  sentTo,
  onChange,
  onPaid,
}: {
  payment: GiftCardPaymentResponse;
  sentTo: string;
  /** Back to the card's amount and names. */
  onChange: () => void;
  /** Stripe has the payment, or may: the backend says from here on how it stands. */
  onPaid: () => void;
}) {
  const [stripe] = useState(() =>
    loadStripe(payment.publishableKey ?? "", {
      stripeAccount: payment.stripeAccount,
    }),
  );
  const frame = useRef<HTMLDivElement>(null);
  const [look, setLook] = useState<ReturnType<typeof appearanceFrom>>();
  useEffect(() => setLook(appearanceFrom(frame.current)), []);
  const amount = formatMoney(payment);
  return (
    <div ref={frame} className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="sf-h m-0 text-[26px]">
          {amount} gift card
          <span className="block font-normal text-[16px] text-quiet">
            The code goes to {sentTo}.
          </span>
        </h2>
        <button
          type="button"
          onClick={onChange}
          className="cursor-pointer border-0 bg-transparent p-2 underline"
        >
          Change
        </button>
      </div>
      {look && (
        <Elements
          stripe={stripe}
          options={{ clientSecret: payment.clientSecret, appearance: look }}
        >
          <PayForm
            amount={amount}
            purchase={payment.purchaseId ?? ""}
            onPaid={onPaid}
          />
        </Elements>
      )}
    </div>
  );
}

function PayForm({
  amount,
  purchase,
  onPaid,
}: {
  amount: string;
  purchase: string;
  onPaid: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function pay(event: FormEvent) {
    event.preventDefault();
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setProblem(undefined);
    // A bank that asks on its own page sends the guest back to this one.
    const back = new URL(window.location.pathname, window.location.origin);
    back.searchParams.set("purchase", purchase);
    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: back.toString() },
      redirect: "if_required",
    });
    setBusy(false);
    // Without a clear refusal the card may have been charged: the next page
    // asks the backend before anyone pays again.
    if (!error || !nothingCharged(error)) {
      onPaid();
      return;
    }
    setProblem(
      `${error.message ?? "The payment did not go through."} Nothing was charged.`,
    );
  }

  return (
    <form onSubmit={pay} aria-label="Card payment" className="grid gap-4">
      <PaymentElement />
      {problem && (
        <p
          role="alert"
          className="m-0 rounded-[calc(var(--sf-r)*0.5)] border border-destructive px-3.5 py-2.5 font-semibold"
        >
          {problem}
        </p>
      )}
      <button
        type="submit"
        disabled={!stripe || busy}
        className="sf-btn w-full cursor-pointer justify-center border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Paying…" : `Pay ${amount}`}
      </button>
    </form>
  );
}

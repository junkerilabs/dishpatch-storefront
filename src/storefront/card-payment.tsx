"use client";

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { type FormEvent, useState } from "react";
import { useStartOrderPayment } from "@/api/generated/endpoints/payment-controller/payment-controller";
import { Button } from "@/components/ui/button";

/** Stripe Connect direct charge: the payment call names the key and account. */
export function CardPayment({ orderId }: { orderId: string }) {
  const [stripe, setStripe] = useState<Promise<Stripe | null>>();
  const start = useStartOrderPayment({
    mutation: {
      onSuccess: ({ data }) => {
        if (data.publishableKey)
          setStripe(
            loadStripe(data.publishableKey, {
              stripeAccount: data.stripeAccount,
            }),
          );
      },
    },
  });
  const clientSecret = start.data?.data.clientSecret;

  if (!stripe || !clientSecret)
    return (
      <Button
        onClick={() => start.mutate({ orderId })}
        disabled={start.isPending}
      >
        Pay by card
      </Button>
    );
  return (
    <Elements stripe={stripe} options={{ clientSecret }}>
      <PayForm />
    </Elements>
  );
}

function PayForm() {
  const stripe = useStripe();
  const elements = useElements();
  const [message, setMessage] = useState<string>();

  async function pay(event: FormEvent) {
    event.preventDefault();
    if (!stripe || !elements) return;
    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: window.location.href },
    });
    setMessage(error.message);
  }

  return (
    <form onSubmit={pay} aria-label="Card payment" className="grid gap-4">
      <PaymentElement />
      {message && <p role="alert">{message}</p>}
      <Button type="submit" disabled={!stripe}>
        Pay
      </Button>
    </form>
  );
}

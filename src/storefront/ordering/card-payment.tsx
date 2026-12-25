"use client";

import {
  Elements,
  ExpressCheckoutElement,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import type { Appearance, Stripe } from "@stripe/stripe-js";
// The "pure" entry adds Stripe's script only when loadStripe is called, so
// the script loads on checkout and on no other page.
import { loadStripe } from "@stripe/stripe-js/pure";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  confirmGuestOrderPayment,
  startGuestOrderPayment,
} from "@/api/generated/endpoints/guest-payment-controller/guest-payment-controller";
import {
  confirmOrderPayment,
  startOrderPayment,
} from "@/api/generated/endpoints/payment-controller/payment-controller";
import type { PaymentResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatMoney } from "@/lib/money";
import { type PaymentPhase, paymentRefusal, phaseOf } from "./payment-rules";

/** How often a payment the bank is still processing is asked about. */
export const processingPollMs = 5000;

type Payer = { orderId?: string; guestToken?: string };

/** A guest pays by the order's link, a signed-in customer by the order. */
const callsFor = ({ orderId, guestToken }: Payer) =>
  guestToken
    ? {
        start: () => startGuestOrderPayment(guestToken),
        confirm: (confirmationToken: string) =>
          confirmGuestOrderPayment(guestToken, { confirmationToken }),
      }
    : {
        start: () => startOrderPayment(orderId ?? ""),
        confirm: (confirmationToken: string) =>
          confirmOrderPayment(orderId ?? "", { confirmationToken }),
      };

/** The theme's colours and corners, for Stripe's own fields. */
function appearanceFrom(element: Element | null): Appearance {
  if (!element) return {};
  const style = getComputedStyle(element);
  const read = (name: string) => style.getPropertyValue(name).trim();
  const variables = {
    colorPrimary: read("--sf-pri"),
    colorBackground: read("--sf-bg"),
    colorText: read("--sf-ink"),
    colorTextSecondary: read("--sf-mut"),
    borderRadius: read("--sf-rb"),
    fontFamily: read("--sf-font-body"),
  };
  return {
    variables: Object.fromEntries(
      // Stripe wants plain values: leave out what the theme does not set
      // or sets with a CSS function Stripe cannot read.
      Object.entries(variables).filter(
        ([, value]) => value && !value.includes("("),
      ),
    ),
  };
}

const note = "m-0 rounded-[calc(var(--sf-r)*0.5)] bg-band px-3.5 py-2.5";

/**
 * Pays for a placed order with a card, Apple Pay or Google Pay. The payment
 * call names the restaurant's own Stripe account, the card becomes a
 * confirmation token in Stripe's fields, and the backend confirms it. Card
 * details never reach this site.
 */
export function CardPayment({
  orderId,
  guestToken,
  helpPhone,
  onPaid,
}: Payer & {
  /** The restaurant's number, for a guest whose card keeps being refused. */
  helpPhone?: string;
  onPaid?: () => void;
}) {
  const [payment, setPayment] = useState<PaymentResponse>();
  const [phase, setPhase] = useState<PaymentPhase>();
  const [message, setMessageOnly] = useState<string>();
  const [declined, setDeclined] = useState(false);
  /** Any new message ends the declined state unless it says otherwise. */
  const setMessage = useCallback((next: string | undefined, card = false) => {
    setMessageOnly(next);
    setDeclined(card);
  }, []);
  const [busy, setBusy] = useState(false);
  const [stripe, setStripe] = useState<Promise<Stripe | null>>();
  const frame = useRef<HTMLDivElement>(null);
  const told = useRef(false);

  const refused = useCallback(
    (problem: unknown) => {
      const refusal = paymentRefusal(
        problem instanceof ApiProblem ? problem : { code: "", status: 0 },
      );
      if (refusal.phase) setPhase(refusal.phase);
      setMessage(refusal.message, refusal.declined);
    },
    [setMessage],
  );

  const start = useCallback(async () => {
    try {
      const { data } = await callsFor({ orderId, guestToken }).start();
      setPayment(data);
      setPhase(phaseOf(data.status));
      if (data.publishableKey)
        setStripe(
          (current) =>
            current ??
            loadStripe(data.publishableKey ?? "", {
              stripeAccount: data.stripeAccount,
            }),
        );
      return data;
    } catch (problem) {
      refused(problem);
      // With nothing to show, the pay step can only offer to try again.
      setPhase((current) => current ?? "pay");
    }
  }, [orderId, guestToken, refused]);

  useEffect(() => {
    void start();
  }, [start]);

  // A payment the bank is still working on is asked about again, quietly.
  useEffect(() => {
    if (phase !== "processing") return;
    const timer = setInterval(() => void start(), processingPollMs);
    return () => clearInterval(timer);
  }, [phase, start]);

  useEffect(() => {
    if (phase !== "paid" || told.current) return;
    told.current = true;
    onPaid?.();
  }, [phase, onPaid]);

  /** The bank's extra check, in Stripe's own window. */
  const finishWithBank = useCallback(
    async (clientSecret: string | undefined) => {
      const loaded = await stripe;
      if (!loaded || !clientSecret) return;
      setBusy(true);
      setMessage(undefined);
      const { error, paymentIntent } = await loaded.handleNextAction({
        clientSecret,
      });
      setBusy(false);
      if (error) {
        setMessage(
          `${error.message ?? "Your bank did not approve the payment."} Nothing was charged.`,
          true,
        );
        // The backend says where the payment stands now.
        const fresh = await start();
        if (fresh && phaseOf(fresh.status) === "bank") setPhase("bank");
        return;
      }
      setPhase(phaseOf(paymentIntent?.status));
    },
    [stripe, start, setMessage],
  );

  const confirm = useCallback(
    async (confirmationToken: string) => {
      try {
        const { data } = await callsFor({ orderId, guestToken }).confirm(
          confirmationToken,
        );
        setPayment(data);
        const next = phaseOf(data.status);
        setPhase(next);
        if (next === "bank") await finishWithBank(data.clientSecret);
        return next !== "pay";
      } catch (problem) {
        refused(problem);
        return false;
      }
    },
    [orderId, guestToken, refused, finishWithBank],
  );

  const amount = formatMoney({
    amount: payment?.amount,
    currency: payment?.currency,
  });
  const clientSecret = payment?.clientSecret;

  return (
    <div ref={frame} className="grid w-full max-w-[520px] gap-4">
      {phase === undefined && <p className="m-0">Getting the payment ready…</p>}
      {phase === "paid" && (
        <p role="status" className={`${note} font-bold`}>
          Payment received{payment?.amount ? `: ${amount}` : ""}. Thank you.
        </p>
      )}
      {phase === "processing" && (
        <p role="status" className={note}>
          <b>Your payment is being processed.</b> You do not need to pay again.
          This page updates by itself when your bank answers.
        </p>
      )}
      {message && phase !== "paid" && phase !== "processing" && (
        <div
          role="alert"
          className="grid gap-1 rounded-[calc(var(--sf-r)*0.5)] border border-destructive px-3.5 py-2.5"
        >
          {declined && (
            <p className="m-0 font-bold text-[19px]">Your card was declined</p>
          )}
          <p className="m-0 font-semibold">{message}</p>
          {declined && (
            <p className="m-0">Your order is saved, with every detail.</p>
          )}
        </div>
      )}
      {phase === "bank" && (
        <div className="grid justify-items-start gap-3">
          <p className="m-0">
            Your bank asks for one more check before it approves this payment.
          </p>
          <button
            type="button"
            disabled={busy || !stripe}
            onClick={() => void finishWithBank(clientSecret)}
            className="sf-btn cursor-pointer border-0 bg-brand text-on-brand disabled:opacity-60"
          >
            {busy ? "Waiting for your bank…" : "Finish with your bank"}
          </button>
        </div>
      )}
      {phase === "pay" &&
        (stripe && clientSecret ? (
          <Elements
            // A new try after a cancelled one has a new secret.
            key={clientSecret}
            stripe={stripe}
            options={{
              clientSecret,
              appearance: appearanceFrom(frame.current),
            }}
          >
            <PayForm
              again={declined}
              amount={payment?.amount ? amount : undefined}
              confirm={confirm}
              setMessage={setMessage}
            />
          </Elements>
        ) : (
          message && (
            <button
              type="button"
              onClick={() => {
                setMessage(undefined);
                void start();
              }}
              className="sf-btn sf-btn-o cursor-pointer justify-self-start bg-transparent"
            >
              Try again
            </button>
          )
        ))}
      {declined && phase === "pay" && (
        <p className="m-0 text-[14px] text-quiet">
          Nothing has been charged. Still stuck? Call{" "}
          {helpPhone ? (
            <a href={`tel:${helpPhone.replace(/[^+\d]/g, "")}`}>{helpPhone}</a>
          ) : (
            "the restaurant"
          )}
          .
        </p>
      )}
    </div>
  );
}

function PayForm({
  again,
  amount,
  confirm,
  setMessage,
}: {
  /** After a refused card: the button offers another try. */
  again: boolean;
  amount: string | undefined;
  confirm: (confirmationToken: string) => Promise<boolean>;
  setMessage: (message: string | undefined) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);

  /** Card details become a token at Stripe; only the token comes back. */
  async function pay() {
    if (!stripe || !elements || busy) return false;
    setBusy(true);
    setMessage(undefined);
    try {
      const { error: invalid } = await elements.submit();
      if (invalid) {
        setMessage(invalid.message);
        return false;
      }
      const { error, confirmationToken } = await stripe.createConfirmationToken(
        { elements },
      );
      if (error || !confirmationToken) {
        setMessage(
          error?.message ?? "We could not read the card. Please try again.",
        );
        return false;
      }
      return await confirm(confirmationToken.id);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void pay();
      }}
      aria-label="Card payment"
      className="grid gap-4"
    >
      {/* Shows Apple Pay or Google Pay only where the device and the
          domain allow them, and nothing otherwise. */}
      <ExpressCheckoutElement
        onConfirm={async (event) => {
          if (!(await pay())) event.paymentFailed({ reason: "fail" });
        }}
      />
      <PaymentElement />
      <button
        type="submit"
        disabled={!stripe || busy}
        className="sf-btn w-full cursor-pointer justify-center border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy
          ? "Paying…"
          : again
            ? `Try payment again${amount ? ` · ${amount}` : ""}`
            : amount
              ? `Pay ${amount}`
              : "Pay"}
      </button>
    </form>
  );
}

"use client";

import {
  Elements,
  ExpressCheckoutElement,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import type {
  Stripe,
  StripeExpressCheckoutElementOptions,
} from "@stripe/stripe-js";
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
import { useCustomer } from "@/storefront/customer";
import { appearanceFrom } from "./card-look";
import {
  cardFieldsOptions,
  cardTypes,
  stripeTools,
  walletButtons,
} from "./card-only";
import { keepLinkForReturn, linkOnReturn } from "./order-attempt";
import {
  type CardSetup,
  type CreditTotal,
  minorUnits,
  nothingCharged,
  type PaymentPhase,
  paymentRefusal,
  phaseOf,
} from "./payment-rules";
import { cardFormEnded, useSavedCards } from "./saved-card-session";

/** How often a payment the bank is still processing is asked about. */
export const processingPollMs = 5000;

/** What a wallet's sheet may call done: the money came, or is on its way. */
const through = (phase: PaymentPhase | undefined) =>
  phase === "paid" || phase === "processing";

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

/**
 * The order was placed from a checkout page that already had the card form
 * (the location's `cardPayment`). The payment is then confirmed with a token
 * made in the browser, and no payment call is needed first.
 */
export type CardFirst = {
  setup: CardSetup;
  stripe: Promise<Stripe | null>;
  /** The placed order's total in the currency's smallest unit. */
  amount: number;
  /** ISO currency code, in lower case as Stripe takes it. */
  currency: string;
  /** The same total, as the guest reads it. */
  label: string;
  /** Where the bank sends the guest back to. */
  returnUrl: string;
  /** The token made from the card the guest entered before ordering. */
  token?: string;
  /** The total changed: the token is used only when the guest presses. */
  wait?: boolean;
};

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
  locationId,
  helpPhone,
  onPaid,
  card,
  credit,
}: Payer & {
  /** Where a signed-in customer's saved cards are: each location has its own. */
  locationId?: string;
  /** The restaurant's number, for a guest whose card keeps being refused. */
  helpPhone?: string;
  onPaid?: () => void;
  card?: CardFirst;
  /** What a credit card pays, when the restaurant adds a surcharge. */
  credit?: CreditTotal;
}) {
  const [payment, setPayment] = useState<PaymentResponse>();
  // An order placed a moment ago with the card form is known to be unpaid.
  const [phase, setPhase] = useState<PaymentPhase | undefined>(
    card ? "pay" : undefined,
  );
  /** The first token is with the backend: no form until it answers. */
  const [taking, setTaking] = useState(Boolean(card?.token && !card.wait));
  const [held, setHeld] = useState(card?.wait ? card.token : undefined);
  const lastToken = useRef<string | undefined>(undefined);
  const sentFirst = useRef(false);
  const [message, setMessageOnly] = useState<string>();
  const [declined, setDeclined] = useState(false);
  /** Any new message ends the declined state unless it says otherwise. */
  const setMessage = useCallback((next: string | undefined, card = false) => {
    setMessageOnly(next);
    setDeclined(card);
  }, []);
  const [busy, setBusy] = useState(false);
  const [stripe, setStripe] = useState<Promise<Stripe | null> | undefined>(
    card?.stripe,
  );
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
              developerTools: stripeTools,
            }),
        );
      return data;
    } catch (problem) {
      refused(problem);
      // With nothing to show, the pay step can only offer to try again.
      setPhase((current) => current ?? "pay");
    }
  }, [orderId, guestToken, refused]);

  const cardFirst = card !== undefined;
  useEffect(() => {
    // With the card form first there is nothing to start: the order is new.
    if (!cardFirst) void start();
  }, [start, cardFirst]);

  // A payment the bank is still working on is asked about again, quietly.
  useEffect(() => {
    if (phase !== "processing") return;
    // Each question waits for the last one's answer.
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const wait = () => {
      timer = setTimeout(async () => {
        await start();
        if (!gone) wait();
      }, processingPollMs);
    };
    wait();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [phase, start]);

  useEffect(() => {
    if (phase !== "paid" || told.current) return;
    told.current = true;
    // Paid: the order's link no longer waits in this tab.
    linkOnReturn();
    onPaid?.();
  }, [phase, onPaid]);

  /** The bank's extra check, in Stripe's own window. */
  const cardsOnly = Boolean(card?.setup.allowedPaymentMethodTypes);
  const finishWithBank = useCallback(
    async (
      clientSecret: string | undefined,
    ): Promise<PaymentPhase | undefined> => {
      const loaded = await stripe;
      if (!loaded || !clientSecret) return undefined;
      setBusy(true);
      setMessage(undefined);
      const { error, paymentIntent } = await loaded.handleNextAction({
        clientSecret,
      });
      setBusy(false);
      if (error) {
        // "Nothing was charged" is said only when Stripe's answer means it.
        const sure = nothingCharged(error);
        setMessage(
          sure
            ? `${error.message ?? "Your bank did not approve the payment."} Nothing was charged.`
            : (paymentRefusal({ code: undefined, status: 0 }).message ?? ""),
          sure,
        );
        if (cardFirst) {
          // A new card, or the same one again, makes a new token.
          setPhase("pay");
          return "pay";
        }
        // The backend says where the payment stands now.
        const fresh = await start();
        if (fresh && phaseOf(fresh.status) === "bank") setPhase("bank");
        return undefined;
      }
      // Where the payment takes cards alone, the backend finishes it: the
      // same token is sent once more after the bank's check.
      const token = lastToken.current;
      if (cardsOnly && token) {
        try {
          const { data } = await callsFor({ orderId, guestToken }).confirm(
            token,
          );
          setPayment(data);
          const after = phaseOf(data.status);
          setPhase(after);
          return after;
        } catch (problem) {
          refused(problem);
          setPhase((current) => (current === "bank" ? "pay" : current));
          return "pay";
        }
      }
      const after = phaseOf(paymentIntent?.status);
      setPhase(after);
      return after;
    },
    [
      stripe,
      start,
      setMessage,
      cardFirst,
      cardsOnly,
      orderId,
      guestToken,
      refused,
    ],
  );

  const confirm = useCallback(
    async (confirmationToken: string) => {
      lastToken.current = confirmationToken;
      if (guestToken) keepLinkForReturn(guestToken);
      try {
        const { data } = await callsFor({ orderId, guestToken }).confirm(
          confirmationToken,
        );
        setPayment(data);
        const next = phaseOf(data.status);
        setPhase(next);
        if (next === "bank")
          return through(await finishWithBank(data.clientSecret));
        return through(next);
      } catch (problem) {
        refused(problem);
        return false;
      }
    },
    [orderId, guestToken, refused, finishWithBank],
  );

  // The card was entered before the order: its token pays for it now.
  const firstToken = card?.wait ? undefined : card?.token;
  useEffect(() => {
    if (!firstToken || sentFirst.current) return;
    sentFirst.current = true;
    void confirm(firstToken).finally(() => setTaking(false));
  }, [firstToken, confirm]);

  const amount = formatMoney({
    amount: payment?.amount,
    currency: payment?.currency,
  });
  const clientSecret = payment?.clientSecret;
  // The form is made for the amount to pay, before or after the order is
  // placed. Made from the payment itself, it would offer whatever the
  // restaurant's Stripe Dashboard has switched on.
  const toPay =
    card ??
    (clientSecret
      ? {
          amount: minorUnits(payment?.amount, payment?.currency),
          currency: payment?.currency?.toLowerCase(),
          label: amount,
          // Without the order's link, which waits in this tab (see pay).
          returnUrl: `${window.location.origin}${window.location.pathname}${guestToken || !orderId ? "" : `?order=${encodeURIComponent(orderId)}`}`,
        }
      : undefined);

  // A credit card tried before left its surcharge in the payment's amount.
  const more =
    credit && toPay?.amount && toPay.amount < credit.units ? credit : undefined;
  const payLabel =
    toPay?.label && more
      ? `${toPay.label}, or ${formatMoney(more)} by credit card`
      : toPay?.label;

  const asking = phase === "pay" && !taking && !(held && !message);
  const customer = useCustomer()?.id;
  const cards = useSavedCards({
    locationId,
    // A guest's order is paid by its link, signed in or not.
    customer: guestToken ? undefined : customer,
    wait: !asking,
  });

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
      {taking && phase === "pay" && (
        <p role="status" className="m-0">
          Taking your payment…
        </p>
      )}
      {held && phase === "pay" && !message && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await confirm(held);
            setBusy(false);
            // Refused or not, the token has been used.
            setHeld(undefined);
          }}
          className="sf-btn w-full cursor-pointer justify-center whitespace-normal border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? "Paying…" : `Pay ${payLabel ?? ""}`.trim()}
        </button>
      )}
      {asking &&
        (stripe && toPay?.amount && toPay.currency && cards.form ? (
          <Elements
            // A new try after a cancelled one has a new secret, and so has a
            // form that was open for too long.
            key={`${card ? "" : clientSecret} ${cards.form.number}`}
            stripe={stripe}
            options={{
              mode: "payment",
              // A wallet's sheet names the most that may be charged.
              amount: more?.units ?? toPay.amount,
              currency: toPay.currency,
              allowedPaymentMethodTypes: cardTypes,
              ...(cards.form.secret
                ? { customerSessionClientSecret: cards.form.secret }
                : {}),
              appearance: appearanceFrom(frame.current),
            }}
          >
            <PayForm
              again={declined}
              amount={payLabel || undefined}
              confirm={confirm}
              setMessage={setMessage}
              returnUrl={toPay.returnUrl}
              wallets={walletButtons(frame.current)}
              renewIfEnded={cards.renewIfEnded}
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
  returnUrl,
  wallets,
  renewIfEnded,
}: {
  /** After a refused card: the button offers another try. */
  again: boolean;
  amount: string | undefined;
  confirm: (confirmationToken: string) => Promise<boolean>;
  setMessage: (message: string | undefined) => void;
  /** Where the bank sends the guest back to. */
  returnUrl: string;
  /** How Apple Pay and Google Pay are shown. */
  wallets: StripeExpressCheckoutElementOptions;
  /** Starts the form again when its saved cards can no longer be used. */
  renewIfEnded: () => boolean;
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
        {
          elements,
          params: { return_url: returnUrl },
        },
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
        if (renewIfEnded()) setMessage(cardFormEnded);
        else void pay();
      }}
      aria-label="Card payment"
      className="grid gap-4"
    >
      {/* Shows Apple Pay and Google Pay where the browser and the domain
          allow them, and nothing otherwise. */}
      <ExpressCheckoutElement
        options={wallets}
        onConfirm={async (event) => {
          if (!(await pay())) event.paymentFailed({ reason: "fail" });
        }}
      />
      <PaymentElement options={cardFieldsOptions} />
      <button
        type="submit"
        disabled={!stripe || busy}
        className="sf-btn w-full cursor-pointer justify-center whitespace-normal border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60"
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

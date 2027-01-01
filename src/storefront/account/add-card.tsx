"use client";

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import type { Stripe } from "@stripe/stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { startSavedCardSetup } from "@/api/generated/endpoints/saved-card-controller/saved-card-controller";
import { appearanceFrom } from "@/storefront/ordering/card-look";
import {
  cardFieldsOptions,
  stripeTools,
} from "@/storefront/ordering/card-only";
import {
  accountInput,
  accountLabel,
  accountPrimary,
  accountQuiet,
  Said,
} from "./account-frame";
import { accountProblem } from "./account-problems";

type Place = { id?: string; name?: string };
type Setup = { secret: string; stripe: Promise<Stripe | null> };

/**
 * Saves a card without an order, in Stripe's own form. The card goes from
 * the browser to Stripe alone. Each location has its own Stripe account, so
 * with several the customer first says which one the card is for.
 */
export function AddCard({
  places,
  onDone,
  onCancel,
}: {
  /** The locations that take cards. */
  places: Place[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [placeId, setPlaceId] = useState(places[0]?.id ?? "");
  const [setup, setSetup] = useState<Setup>();
  const [problem, setProblem] = useState<string>();
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    setSetup(undefined);
    setProblem(undefined);
    startSavedCardSetup(placeId)
      .then(({ data }) => {
        if (current)
          setSetup({
            secret: data.clientSecret ?? "",
            stripe: loadStripe(data.publishableKey ?? "", {
              stripeAccount: data.stripeAccount,
              developerTools: stripeTools,
            }),
          });
      })
      .catch((error) => {
        if (current) setProblem(accountProblem(error));
      });
    return () => {
      current = false;
    };
  }, [placeId]);

  return (
    <div ref={frame} className="grid gap-4 border-line border-t pt-4">
      <h3 className="sf-h m-0 text-[18px]">Add a card</h3>
      {places.length > 1 && (
        <label className={accountLabel}>
          For orders from
          <select
            className={accountInput}
            value={placeId}
            onChange={(event) => setPlaceId(event.target.value)}
          >
            {places.map((place) => (
              <option key={place.id} value={place.id}>
                {place.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {setup ? (
        <Elements
          key={setup.secret}
          stripe={setup.stripe}
          options={{
            clientSecret: setup.secret,
            appearance: appearanceFrom(frame.current),
          }}
        >
          <CardForm onDone={onDone} onCancel={onCancel} />
        </Elements>
      ) : (
        <>
          {problem ? (
            <Said text={problem} />
          ) : (
            <p className="m-0 text-quiet">Opening the card form…</p>
          )}
          <button
            type="button"
            className={`${accountQuiet} min-h-[44px] justify-self-start`}
            onClick={onCancel}
          >
            Cancel
          </button>
        </>
      )}
    </div>
  );
}

function CardForm({
  onDone,
  onCancel,
}: {
  onDone: () => void;
  onCancel: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setProblem(undefined);
    const { error } = await stripe.confirmSetup({
      elements,
      // A bank's check opens over this page. Only one that has to leave it
      // comes back to this address.
      redirect: "if_required",
      confirmParams: {
        return_url: `${window.location.origin}${window.location.pathname}`,
        // They asked for it to be kept, so checkout offers it. Stripe's form
        // leaves out a card that does not say so.
        payment_method_data: { allow_redisplay: "always" },
      },
    });
    setBusy(false);
    if (error)
      setProblem(
        error.message ?? "We could not save the card. Please try again.",
      );
    else onDone();
  }

  return (
    <form onSubmit={save} aria-label="Add a card" className="grid gap-3.5">
      <PaymentElement options={cardFieldsOptions} />
      <Said text={problem} />
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          className={`${accountPrimary} min-h-[48px]`}
          disabled={busy || !stripe}
        >
          {busy ? "Saving…" : "Save card"}
        </button>
        <button
          type="button"
          className={`${accountQuiet} min-h-[44px]`}
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

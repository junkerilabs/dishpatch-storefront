import { useCallback, useEffect, useState } from "react";
import { openSavedCardSession } from "@/api/generated/endpoints/saved-card-controller/saved-card-controller";

export type CardForm = {
  /** Goes up each time Stripe's form has to be made again. */
  number: number;
  /** Lets Stripe's form offer this customer's cards and save a new one. */
  secret?: string;
  /** When Stripe stops taking the secret, half an hour after it was made. */
  until?: number;
};

const noSecret = (last: CardForm | undefined): CardForm =>
  last && !last.secret ? last : { number: (last?.number ?? 0) + 1 };

/**
 * What Stripe's payment form is made with for whoever is paying, once that
 * is known. A signed-in customer's cards are kept by Stripe, on the
 * restaurant's own account, and only Stripe's form reads them: this site
 * gets a secret that opens them for a short time. A guest's form has none,
 * so it takes a card and offers to save nothing. So does a customer's when
 * the backend cannot make one: they can still pay.
 */
export function useSavedCards({
  locationId,
  customer,
  wait = false,
}: {
  locationId: string | undefined;
  /** The signed-in customer's id. Nobody, for a guest. */
  customer: string | undefined;
  /** It is not known yet who is here, or no form is needed yet. */
  wait?: boolean;
}): { form: CardForm | undefined; renewIfEnded: () => boolean } {
  const [form, setForm] = useState<CardForm>();
  const [round, setRound] = useState(0);

  // Another person, or another location's cards: the last one's secret goes
  // before anything is drawn with it, and the form is made again without it.
  const whose = `${customer ?? ""} ${locationId ?? ""}`;
  const [madeFor, setMadeFor] = useState(whose);
  if (whose !== madeFor) {
    setMadeFor(whose);
    setForm((last) => (last?.secret ? noSecret(last) : last));
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new round asks for a new secret
  useEffect(() => {
    if (wait) return;
    if (!customer || !locationId) {
      setForm(noSecret);
      return;
    }
    let current = true;
    openSavedCardSession(locationId)
      .then(({ data }) => {
        if (current)
          setForm((last) => ({
            number: (last?.number ?? 0) + 1,
            secret: data.customerSessionClientSecret,
            until: data.expiresAt ? Date.parse(data.expiresAt) : undefined,
          }));
      })
      .catch(() => {
        if (current) setForm(noSecret);
      });
    return () => {
      current = false;
    };
  }, [wait, customer, locationId, round]);

  /** True when the secret has ended: a new form is on its way. */
  const until = form?.until;
  const renewIfEnded = useCallback(() => {
    if (until === undefined || Date.now() < until) return false;
    setRound((last) => last + 1);
    return true;
  }, [until]);

  return { form, renewIfEnded };
}

export const cardFormEnded =
  "The card form was open for a long time, so we started it again. Please choose or enter your card once more.";

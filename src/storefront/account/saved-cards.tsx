"use client";

import { CreditCard } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useState } from "react";
import {
  listSavedCards,
  makeSavedCardDefault,
  removeSavedCard,
} from "@/api/generated/endpoints/saved-card-controller/saved-card-controller";
import type { SavedCardResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import {
  accountCard,
  accountHeading,
  accountLink,
  accountQuiet,
  Said,
} from "./account-frame";
import { accountProblem } from "./account-problems";

// Stripe's form is fetched when someone adds a card, not with the page.
const AddCard = dynamic(() => import("./add-card").then((m) => m.AddCard));

type Place = { id?: string; name?: string };
/** A card, and where it can be used: a location that takes cards has its own. */
type Card = SavedCardResponse & { places: Place[] };

const brands: Record<string, string> = {
  amex: "American Express",
  diners: "Diners Club",
  discover: "Discover",
  jcb: "JCB",
  mastercard: "Mastercard",
  unionpay: "UnionPay",
  visa: "Visa",
};

export const cardName = ({ brand, last4 }: SavedCardResponse) =>
  `${brands[brand ?? ""] ?? "Card"} ending ${last4}`;

/** "Expires 08/28", as it is printed on the card. */
export function cardExpiry(
  { expMonth, expYear }: SavedCardResponse,
  now = new Date(),
) {
  if (!expMonth || !expYear) return undefined;
  // A card is good to the end of its month.
  const over = now >= new Date(expYear, expMonth, 1);
  const date = `${String(expMonth).padStart(2, "0")}/${String(expYear % 100).padStart(2, "0")}`;
  return `${over ? "Expired" : "Expires"} ${date}`;
}

/** Each card once, though two locations may share one Stripe account. */
export function cardsOf(
  lists: { place: Place; cards: SavedCardResponse[] }[],
): Card[] {
  const found = new Map<string, Card>();
  for (const { place, cards } of lists)
    for (const card of cards) {
      if (!card.id) continue;
      const known = found.get(card.id);
      if (known) known.places.push(place);
      else found.set(card.id, { ...card, places: [place] });
    }
  return [...found.values()];
}

/**
 * The cards the customer saved at checkout: see them and remove them. Stripe
 * keeps them, on the account of the location they were saved at. This page
 * asks for what its owner knows a card by, and stores nothing.
 */
export function SavedCards({ locations }: { locations: Place[] }) {
  const [cards, setCards] = useState<Card[]>();
  /** The locations that take cards: with one, its name says nothing. */
  const [taking, setTaking] = useState<Place[]>([]);
  const [adding, setAdding] = useState(false);
  /** The card whose "Edit" is open. */
  const [openId, setOpenId] = useState<string>();
  const [unread, setUnread] = useState<"failed" | "unconfirmed">();
  const [said, setSaid] = useState<{ ok: boolean; text: string }>();
  const [busyId, setBusyId] = useState<string>();
  const id = useId();

  const read = useCallback(async () => {
    try {
      const lists = await Promise.all(
        locations.map(async (place) => {
          try {
            const { data } = await listSavedCards(place.id ?? "");
            return { place, cards: data };
          } catch (error) {
            // A location that takes no cards has none to show.
            if (
              error instanceof ApiProblem &&
              (error.code === "PAYMENTS_NOT_CONFIGURED" || error.status === 404)
            )
              return undefined;
            throw error;
          }
        }),
      );
      const known = lists.filter((list) => list !== undefined);
      setTaking(known.map(({ place }) => place));
      setCards(cardsOf(known));
      setUnread(undefined);
    } catch (error) {
      // The backend keeps saved cards for confirmed email addresses only.
      setUnread(
        error instanceof ApiProblem && error.code === "EMAIL_NOT_VERIFIED"
          ? "unconfirmed"
          : "failed",
      );
    }
  }, [locations]);
  useEffect(() => {
    void read();
  }, [read]);

  async function makeDefault(card: Card) {
    const place = card.places[0]?.id;
    if (!card.id || !place) return;
    setSaid(undefined);
    setBusyId(card.id);
    try {
      await makeSavedCardDefault(place, card.id);
      setOpenId(undefined);
      setSaid({
        ok: true,
        text: `${cardName(card)} is offered first at checkout from now on.`,
      });
    } catch (error) {
      setSaid({ ok: false, text: accountProblem(error) });
    } finally {
      await read();
      setBusyId(undefined);
    }
  }

  async function remove(card: Card) {
    const place = card.places[0]?.id;
    if (!card.id || !place) return;
    setSaid(undefined);
    setBusyId(card.id);
    try {
      await removeSavedCard(place, card.id);
      setSaid({ ok: true, text: "Card removed." });
    } catch (error) {
      // Already gone is what was asked for.
      if (!(error instanceof ApiProblem && error.status === 404))
        setSaid({ ok: false, text: accountProblem(error) });
    } finally {
      await read();
      setBusyId(undefined);
    }
  }

  // Nothing to say while it is being read, or where no card is ever taken.
  if (!unread && (cards === undefined || taking.length === 0)) return null;
  return (
    <section aria-labelledby={`${id}-h`} className={`${accountCard} gap-2!`}>
      <h2 id={`${id}-h`} className={accountHeading}>
        Payment methods
      </h2>
      {unread === "failed" && (
        <Said text="We could not read your saved cards. Reload the page to try again." />
      )}
      {unread === "unconfirmed" && (
        <p className="m-0 text-quiet">
          Confirm your email address to save cards: use the link in the email we
          sent you.
        </p>
      )}
      {cards?.length === 0 && !unread && (
        <p className="m-0 text-quiet">
          No saved cards yet. Add one here, or save it when you pay, to check
          out faster.
        </p>
      )}
      {cards && cards.length > 0 && (
        <ul className="m-0 grid list-none p-0">
          {cards.map((card) => (
            <li
              key={card.id}
              className="flex flex-wrap items-center gap-3 border-line border-b py-3.5"
            >
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-band text-brand"
              >
                <CreditCard className="size-[18px]" />
              </span>
              <div className="grid min-w-0 flex-1 gap-0.5 [overflow-wrap:anywhere]">
                <span className="flex flex-wrap items-center gap-2 font-bold">
                  {cardName(card)}
                  {card.isDefault && (
                    <span className="rounded-full bg-band px-2.5 py-0.5 font-bold text-[12px] uppercase tracking-[0.04em]">
                      Default
                    </span>
                  )}
                </span>
                <span className="text-[15px] text-quiet">
                  {cardExpiry(card)}
                </span>
                {taking.length > 1 && (
                  <span className="text-[14px] text-quiet">
                    Saved at {card.places.map(({ name }) => name).join(", ")}
                  </span>
                )}
              </div>
              <button
                type="button"
                className={`${accountQuiet} min-h-[44px]`}
                aria-expanded={openId === card.id}
                onClick={() =>
                  setOpenId(openId === card.id ? undefined : card.id)
                }
              >
                {openId === card.id ? "Close" : "Edit"}
                <span className="sr-only"> {cardName(card)}</span>
              </button>
              {openId === card.id && (
                <div className="flex basis-full flex-wrap gap-x-5 pl-[52px]">
                  {/* A backend that cannot keep a default says nothing of one. */}
                  {card.isDefault === false && (
                    <button
                      type="button"
                      className={`${accountQuiet} min-h-[44px]`}
                      disabled={busyId === card.id}
                      onClick={() => void makeDefault(card)}
                    >
                      Make default
                      <span className="sr-only">: {cardName(card)}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={`${accountQuiet} min-h-[44px]`}
                    disabled={busyId === card.id}
                    onClick={() => void remove(card)}
                  >
                    Remove<span className="sr-only"> {cardName(card)}</span>
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Said ok={said?.ok} text={said?.text} />
      {adding ? (
        <AddCard
          places={taking}
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            setSaid({ ok: true, text: "Card added." });
            void read();
          }}
        />
      ) : (
        !unread && (
          <button
            type="button"
            className={`${accountLink} justify-self-start [font-size:inherit]!`}
            onClick={() => {
              setSaid(undefined);
              setAdding(true);
            }}
          >
            <span aria-hidden>+ </span>Add a card
          </button>
        )
      )}
      <p className="m-0 text-[14px] text-quiet">
        Cards are held by our payment provider, never on this site.
      </p>
    </section>
  );
}

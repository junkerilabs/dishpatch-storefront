"use client";

import type { TurnstileInstance } from "@marsidev/react-turnstile";
import { type FormEvent, useId, useRef, useState } from "react";
import { buyGiftCard } from "@/api/generated/endpoints/gift-card-shop-controller/gift-card-shop-controller";
import type { GiftCardPaymentResponse } from "@/api/generated/model";
import { useIdempotencyKey } from "@/api/idempotency";
import { BotCheck } from "@/components/bot-check";
import { formatMoney } from "@/lib/money";
import { area, input } from "@/storefront/fields";
import { GiftCardBought } from "./gift-card-bought";
import { GiftCardPayment } from "./gift-card-payment";
import {
  type GiftCardOffer,
  type GiftCardProblem,
  giftCardProblem,
  readAmount,
  usualAmounts,
} from "./gift-card-rules";

const label = "grid gap-1.5 font-bold text-[14px]";
const choices = "m-0 grid gap-2 border-0 p-0";
const choice =
  "flex min-h-[50px] cursor-pointer items-center justify-center gap-2 rounded-button border border-line bg-page px-4 font-bold text-[16px] has-checked:border-brand has-checked:bg-brand has-checked:text-on-brand has-focus-visible:outline-2 has-focus-visible:outline-brand has-focus-visible:outline-offset-2";

/** What the guest typed. It stays when they come back from paying. */
const empty = {
  amount: "",
  other: "",
  name: "",
  email: "",
  gift: false,
  toName: "",
  toEmail: "",
  message: "",
};

/** Sells a gift card: how much and whom for, then the payment, then thanks. */
export function GiftCardShop({
  locationId,
  restaurant,
  offer,
  purchase,
  phone,
  turnstileSiteKey,
}: {
  locationId?: string;
  restaurant: string;
  /** Nothing when the restaurant stopped selling them. */
  offer?: GiftCardOffer;
  /** The purchase whose buyer comes back from their bank. */
  purchase?: string;
  /** The restaurant's number, for a payment that got stuck. */
  phone?: string;
  turnstileSiteKey?: string;
}) {
  const id = useId();
  const usual = offer ? usualAmounts(offer) : [];
  const [card, setCard] = useState({ ...empty, amount: usual[1] ?? "other" });
  const [payment, setPayment] = useState<GiftCardPaymentResponse>();
  const [bought, setBought] = useState(purchase);
  const [problem, setProblem] = useState<GiftCardProblem>();
  const [busy, setBusy] = useState(false);
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance | null>(null);
  const attempt = useIdempotencyKey();

  if (bought)
    return (
      <GiftCardBought
        purchase={bought}
        phone={phone}
        again={
          offer &&
          (() => {
            setBought(undefined);
            setPayment(undefined);
            attempt.done();
            setCard({ ...empty, amount: usual[1] ?? "other" });
            // A page that is loaded again doesn't show the old purchase.
            window.history.replaceState(null, "", window.location.pathname);
          })
        }
      />
    );
  if (!offer || !locationId)
    return (
      <p className="m-0">
        {restaurant} doesn't sell gift cards here right now.
      </p>
    );
  if (payment)
    return (
      <GiftCardPayment
        payment={payment}
        sentTo={card.gift ? card.toEmail : card.email}
        onChange={() => setPayment(undefined)}
        onPaid={() => setBought(payment.purchaseId)}
      />
    );

  const set = (change: Partial<typeof empty>) =>
    setCard((now) => ({ ...now, ...change }));

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !offer || !locationId) return;
    const form = event.currentTarget;
    const read = readAmount(
      offer,
      card.amount === "other" ? card.other : card.amount,
    );
    if ("problem" in read) {
      setProblem({ text: read.problem, field: "amount" });
      form.querySelector<HTMLElement>('[name="other"]')?.focus();
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      const message = card.message.trim();
      const wanted = {
        amount: read.amount,
        name: card.name.trim(),
        email: card.email.trim(),
        ...(card.gift
          ? {
              recipient: {
                name: card.toName.trim(),
                email: card.toEmail.trim(),
                ...(message ? { message } : {}),
              },
            }
          : {}),
      };
      const { data } = await buyGiftCard(locationId, wanted, {
        // Sent again as it was, a purchase gets the payment it started.
        "Idempotency-Key": attempt.keyFor({ locationId, ...wanted }),
        ...(botToken ? { "X-Turnstile-Token": botToken } : {}),
      });
      setPayment(data);
    } catch (error) {
      setProblem(giftCardProblem(error));
    } finally {
      // A bot check's token works once.
      setBotToken(undefined);
      botCheck.current?.reset();
      setBusy(false);
    }
  }

  const problemOf = (field: string) => ({
    "aria-invalid": problem?.field === field ? true : undefined,
    "aria-describedby": problem?.field === field ? `${id}-problem` : undefined,
  });

  return (
    <form
      onSubmit={start}
      aria-label="Buy a gift card"
      className="grid gap-[22px]"
    >
      <fieldset className={choices}>
        <legend className="mb-2 p-0 font-bold text-[14px]">How much?</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[...usual, "other"].map((amount) => (
            <label key={amount} className={choice}>
              <input
                type="radio"
                name="amount"
                className="sr-only"
                checked={card.amount === amount}
                onChange={() => set({ amount })}
              />
              {amount === "other"
                ? "Other"
                : formatMoney({ amount, currency: offer.currency }).replace(
                    /\.00$/,
                    "",
                  )}
            </label>
          ))}
        </div>
        {card.amount === "other" && (
          <label className={label}>
            Amount
            <input
              name="other"
              inputMode="decimal"
              className={input}
              value={card.other}
              onChange={(event) => set({ other: event.target.value })}
              placeholder="$40"
              required
              maxLength={9}
              {...problemOf("amount")}
            />
          </label>
        )}
      </fieldset>
      <fieldset className={choices}>
        <legend className="mb-2 p-0 font-bold text-[14px]">
          Who is it for?
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {[false, true].map((gift) => (
            <label key={String(gift)} className={choice}>
              <input
                type="radio"
                name="gift"
                className="sr-only"
                checked={card.gift === gift}
                onChange={() => set({ gift })}
              />
              {gift ? "Someone else" : "Me"}
            </label>
          ))}
        </div>
      </fieldset>
      {card.gift && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>
              Their name
              <input
                name="toName"
                className={input}
                value={card.toName}
                onChange={(event) => set({ toName: event.target.value })}
                autoComplete="off"
                required
                maxLength={100}
                {...problemOf("recipient.name")}
              />
            </label>
            <label className={label}>
              Their email
              <input
                name="toEmail"
                type="email"
                className={input}
                value={card.toEmail}
                onChange={(event) => set({ toEmail: event.target.value })}
                autoComplete="off"
                required
                maxLength={254}
                {...problemOf("recipient.email")}
              />
            </label>
          </div>
          <label className={label}>
            Your message (optional)
            <textarea
              name="message"
              className={`${area} min-h-[96px]`}
              value={card.message}
              onChange={(event) => set({ message: event.target.value })}
              maxLength={300}
              {...problemOf("recipient.message")}
            />
          </label>
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Your name
          <input
            name="name"
            className={input}
            value={card.name}
            onChange={(event) => set({ name: event.target.value })}
            autoComplete="name"
            required
            maxLength={100}
            {...problemOf("name")}
          />
        </label>
        <label className={label}>
          Your email
          <input
            name="email"
            type="email"
            className={input}
            value={card.email}
            onChange={(event) => set({ email: event.target.value })}
            autoComplete="email"
            required
            maxLength={254}
            {...problemOf("email")}
          />
        </label>
      </div>
      {turnstileSiteKey && (
        <BotCheck
          ref={botCheck}
          siteKey={turnstileSiteKey}
          options={{ action: "gift-card" }}
          onSuccess={setBotToken}
          onExpire={() => setBotToken(undefined)}
        />
      )}
      {problem && (
        <p
          role="alert"
          id={`${id}-problem`}
          className="m-0 rounded-[calc(var(--sf-r)*0.5)] border border-destructive px-3.5 py-2.5 font-semibold"
        >
          {problem.text}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="sf-btn cursor-pointer justify-center border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "One moment…" : "Continue to payment"}
      </button>
    </form>
  );
}

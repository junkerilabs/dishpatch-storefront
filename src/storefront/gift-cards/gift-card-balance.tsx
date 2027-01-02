"use client";

import type { TurnstileInstance } from "@marsidev/react-turnstile";
import { type FormEvent, useRef, useState } from "react";
import { checkGiftCardBalance } from "@/api/generated/endpoints/gift-card-shop-controller/gift-card-shop-controller";
import type { GiftCardBalanceResponse } from "@/api/generated/model";
import { BotCheck } from "@/components/bot-check";
import { formatMoney } from "@/lib/money";
import { input } from "@/storefront/fields";
import { codeAsTyped, giftCardProblem } from "./gift-card-rules";

/** Says what is left on the card that a guest has. */
export function GiftCardBalance({
  turnstileSiteKey,
}: {
  turnstileSiteKey?: string;
}) {
  const [code, setCode] = useState("");
  const [card, setCard] = useState<GiftCardBalanceResponse>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance | null>(null);

  async function check(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(undefined);
    setCard(undefined);
    try {
      const { data } = await checkGiftCardBalance(
        { code },
        botToken ? { "X-Turnstile-Token": botToken } : undefined,
      );
      setCard(data);
    } catch (error) {
      setProblem(giftCardProblem(error).text);
    } finally {
      // A bot check's token works once.
      setBotToken(undefined);
      botCheck.current?.reset();
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={check}
      aria-label="Check a gift card"
      className="grid gap-4"
    >
      <h2 className="sf-h m-0 text-[26px]">What is left on a card</h2>
      <label className="grid gap-1.5 font-bold text-[14px]">
        Gift card code
        <input
          name="code"
          className={`${input} font-mono`}
          value={code}
          onChange={(event) => setCode(codeAsTyped(event.target.value))}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          pattern="(?:[A-Z0-9]{4}-){3}[A-Z0-9]{4}"
          title="The 16 letters and digits on the card"
          required
        />
      </label>
      {turnstileSiteKey && (
        <BotCheck
          ref={botCheck}
          siteKey={turnstileSiteKey}
          options={{ action: "gift-card-balance" }}
          onSuccess={setBotToken}
          onExpire={() => setBotToken(undefined)}
        />
      )}
      {problem && (
        <p role="alert" className="m-0 font-semibold text-destructive">
          {problem}
        </p>
      )}
      {card && (
        <p role="status" className="m-0">
          <b className="block text-[26px]">
            {formatMoney({ amount: card.balance, currency: card.currency })}
          </b>
          {card.blocked
            ? "This card is blocked and can't pay. Please call the restaurant."
            : `is left on the card that ends in ${card.lastFour}.`}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="sf-btn sf-btn-o cursor-pointer justify-self-start disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Checking…" : "Check the balance"}
      </button>
    </form>
  );
}

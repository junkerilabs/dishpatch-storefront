"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { type FormEvent, useId, useRef, useState } from "react";
import { lookUpGuestOrder } from "@/api/generated/endpoints/guest-order-controller/guest-order-controller";
import type { OrderResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { lookupProblem, orderNumberFrom } from "./track-rules";

const input =
  "min-h-[50px] w-full rounded-button border border-line bg-page px-3.5 text-[16px] text-ink aria-[invalid=true]:border-destructive";
const label = "grid content-start gap-1.5 font-bold text-[14px]";

/**
 * Finds a guest's order by its number and the email it was placed with, for
 * a guest who no longer has the link. Whatever is wrong with the pair, the
 * answer is the same.
 */
export function FindOrder({
  turnstileSiteKey,
  note,
  onFound,
}: {
  turnstileSiteKey?: string;
  /** Why the guest is here: a link that opened nothing, for instance. */
  note?: string;
  onFound: (order: OrderResponse) => void;
}) {
  const id = useId();
  const [number, setNumber] = useState("");
  const [email, setEmail] = useState("");
  const [missing, setMissing] = useState<"number" | "email">();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance>(null);
  const form = useRef<HTMLFormElement>(null);

  async function find(event: FormEvent) {
    event.preventDefault();
    const orderNumber = orderNumberFrom(number);
    const address = email.trim();
    const lacks = !orderNumber
      ? "number"
      : !/^\S+@\S+\.\S+$/.test(address)
        ? "email"
        : undefined;
    setMissing(lacks);
    setProblem(undefined);
    if (lacks) {
      form.current?.querySelector<HTMLElement>(`[name="${lacks}"]`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const { data } = await lookUpGuestOrder(
        { orderNumber, email: address },
        botToken ? { "X-Turnstile-Token": botToken } : undefined,
      );
      onFound(data);
    } catch (error) {
      setProblem(
        lookupProblem(error instanceof ApiProblem ? error : { status: 0 }),
      );
      // A check is good for one try.
      botCheck.current?.reset();
      setBotToken(undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid max-w-[34rem] gap-5">
      <div className="grid gap-2.5">
        <h1 className="sf-h m-0 text-(length:--sf-h2)">Find your order</h1>
        {note && <p className="m-0 font-semibold">{note}</p>}
        <p className="m-0 text-quiet">
          Enter the order number from your confirmation email and the email
          address you ordered with. The link in that email opens your order too.
        </p>
      </div>
      <form
        ref={form}
        // A press before the page is ready must not put the email in the address.
        method="post"
        noValidate
        onSubmit={find}
        aria-label="Find your order"
        className="grid gap-4 rounded-panel border border-line bg-card p-[22px]"
      >
        <label className={label}>
          Order number
          <input
            name="number"
            className={input}
            value={number}
            onChange={(event) => setNumber(event.target.value)}
            maxLength={41}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="A-1042"
            aria-required
            aria-invalid={missing === "number" || undefined}
            aria-describedby={missing === "number" ? `${id}-number` : undefined}
          />
          {missing === "number" && (
            <span
              id={`${id}-number`}
              className="font-semibold text-destructive"
            >
              Enter your order number.
            </span>
          )}
        </label>
        <label className={label}>
          Email
          <input
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            className={input}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            maxLength={254}
            aria-required
            aria-invalid={missing === "email" || undefined}
            aria-describedby={missing === "email" ? `${id}-email` : undefined}
          />
          {missing === "email" && (
            <span id={`${id}-email`} className="font-semibold text-destructive">
              Enter the email address you ordered with.
            </span>
          )}
        </label>
        {turnstileSiteKey && (
          <Turnstile
            ref={botCheck}
            siteKey={turnstileSiteKey}
            options={{ action: "guest-order-lookup" }}
            onSuccess={setBotToken}
          />
        )}
        <p role="alert" className="m-0 font-semibold empty:hidden">
          {problem}
        </p>
        <button
          type="submit"
          disabled={busy}
          className="sf-btn sf-btn-p cursor-pointer justify-center justify-self-start disabled:cursor-wait disabled:opacity-70"
        >
          {busy ? "Looking…" : "Find my order"}
        </button>
      </form>
    </div>
  );
}

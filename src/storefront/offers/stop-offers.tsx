"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import {
  restartOfferEmails,
  stopOfferEmails,
} from "@/api/generated/endpoints/offer-email-controller/offer-email-controller";
import { ApiProblem } from "@/api/http";
import { pages } from "@/storefront/site/pages";

const card =
  "mx-auto grid w-full max-w-[480px] grid-cols-[minmax(0,1fr)] gap-4 rounded-panel border border-line bg-card p-[clamp(20px,3cqi,30px)]";

/** A token from an email is plain text of a modest length, or it is not one. */
const tokenFrom = (value: string | null) =>
  value && /^[A-Za-z0-9._~-]{1,100}$/.test(value) ? value : undefined;

type State = "asking" | "stopped" | "on" | "old" | "failed" | "none";

/**
 * "Stop these emails" at the foot of an offer leads here. Opening the page
 * stops them: nothing to sign in to, fill in or press (KAN-514). One button
 * undoes a stop by mistake. The token is taken out of the address as soon as
 * the page has read it.
 */
export function StopOffers({
  restaurant,
  phone,
}: {
  restaurant: string;
  /** Who to call when the link doesn't work. */
  phone?: string;
}) {
  const ids = useId();
  const [state, setState] = useState<State>("asking");
  const [email, setEmail] = useState<string>();
  const [busy, setBusy] = useState(false);
  const token = useRef<string>(undefined);
  const started = useRef(false);

  async function choose(wanted: boolean) {
    if (!token.current) return setState("none");
    setBusy(true);
    try {
      const { data } = await (wanted ? restartOfferEmails : stopOfferEmails)(
        token.current,
      );
      setEmail(data.email);
      setState(data.wanted ? "on" : "stopped");
    } catch (error) {
      setState(
        error instanceof ApiProblem && error.status === 404 ? "old" : "failed",
      );
    } finally {
      setBusy(false);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: once, with the address the page was opened with
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const url = new URL(window.location.href);
    token.current = tokenFrom(url.searchParams.get("token"));
    if (url.searchParams.has("token")) {
      url.searchParams.delete("token");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
    void choose(false);
  }, []);

  if (state === "asking")
    return (
      <section className={card} aria-busy="true">
        <p role="status" className="m-0 text-quiet">
          Unsubscribing…
        </p>
      </section>
    );

  const at = email ? ` to ${email}` : "";
  const says = {
    stopped: {
      title: "You’re unsubscribed",
      text: `${restaurant} won’t send offers${at}. You’ll still get order emails.`,
    },
    on: {
      title: "You’re subscribed",
      text: `${restaurant} will send you offers${at}.`,
    },
    old: {
      title: "This link doesn’t work",
      text: `Use the unsubscribe link in a recent offer, or ${phone ? `call ${phone}` : "call us"}.`,
    },
    none: {
      title: "Unsubscribe from offers",
      text: "Use the unsubscribe link in one of our offers.",
    },
    failed: {
      title: "Something went wrong",
      text: "You’re still subscribed. Please try again.",
    },
  }[state];

  return (
    <section aria-labelledby={`${ids}-title`} className={card}>
      <h1 id={`${ids}-title`} className="sf-h m-0 text-[32px]">
        {says.title}
      </h1>
      <p
        role={state === "stopped" || state === "on" ? "status" : undefined}
        className="m-0 [overflow-wrap:anywhere]"
      >
        {says.text}
      </p>
      {state === "stopped" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void choose(true)}
          className="sf-btn sf-btn-o w-full cursor-pointer justify-center disabled:opacity-60"
        >
          {busy ? "One moment…" : "Resubscribe"}
        </button>
      )}
      {(state === "on" || state === "failed") && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void choose(false)}
          className="sf-btn sf-btn-o w-full cursor-pointer justify-center disabled:opacity-60"
        >
          {busy ? "One moment…" : state === "on" ? "Unsubscribe" : "Try again"}
        </button>
      )}
      <Link href={pages.menu} className="justify-self-center font-semibold">
        See the menu
      </Link>
    </section>
  );
}

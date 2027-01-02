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
          Stopping the offers…
        </p>
      </section>
    );

  const at = email ? ` at ${email}` : "";
  const says = {
    stopped: {
      title: "You won’t get our offers any more",
      text: `${restaurant} sends you no more offers${at}. Emails about your orders go on.`,
    },
    on: {
      title: "You get our offers again",
      text: `${restaurant} sends you offers${at}.`,
    },
    old: {
      title: "We don’t know this link",
      text: `Use the link at the foot of one of our offers, or ${phone ? `call ${phone}` : "call us"} and we stop them for you.`,
    },
    none: {
      title: "Stop offers by email",
      text: "Use the link “Stop these emails” at the foot of one of our offers.",
    },
    failed: {
      title: "That didn’t work just now",
      text: "Something went wrong on our side, and the offers are still on.",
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
          {busy ? "One moment…" : "Send me offers again"}
        </button>
      )}
      {(state === "on" || state === "failed") && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void choose(false)}
          className="sf-btn sf-btn-o w-full cursor-pointer justify-center disabled:opacity-60"
        >
          {busy
            ? "One moment…"
            : state === "on"
              ? "Stop the offers"
              : "Try again"}
        </button>
      )}
      <Link href={pages.menu} className="justify-self-center font-semibold">
        See the menu
      </Link>
    </section>
  );
}

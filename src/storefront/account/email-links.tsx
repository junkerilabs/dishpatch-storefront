"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { resendVerification } from "@/api/generated/endpoints/profile-controller/profile-controller";
import {
  confirmEmail,
  verifyEmail,
} from "@/api/generated/endpoints/sign-in-controller/sign-in-controller";
import { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { pages } from "@/storefront/site/pages";

const card =
  "mx-auto grid w-full max-w-[480px] grid-cols-[minmax(0,1fr)] gap-4 rounded-panel border border-line bg-card p-[clamp(20px,3cqi,30px)]";
const primary =
  "sf-btn w-full cursor-pointer justify-center border-0 bg-brand text-on-brand no-underline disabled:cursor-not-allowed disabled:opacity-60";
const signInHref = pages.signIn ?? "/";
const accountHref = pages.account ?? "/";

/** A token from an email is plain text of a modest length, or it is not one. */
const tokenFrom = (value: string | null) =>
  value && /^[A-Za-z0-9._~-]{1,100}$/.test(value) ? value : undefined;

type Kind = "verify" | "change";
type Outcome = "asking" | "done" | "old" | "wait" | "failed" | "none";

const words = {
  verify: {
    asking: "Confirming your email…",
    doneTitle: "Your email is confirmed",
    done: "Thank you. Your account is ready to use.",
    oldTitle: "This link no longer works",
    old: "A confirmation link works once, and for a short time. If your email is already confirmed, there is nothing more to do.",
    noneTitle: "Confirm your email",
    none: "Open this page with the link in the email we sent you, or send yourself a new one.",
  },
  change: {
    asking: "Confirming your new email…",
    doneTitle: "Your sign-in email is changed",
    done: "From now on, sign in with your new email address. You may be asked to sign in again.",
    oldTitle: "This link no longer works",
    old: "A link to change your email works once, and for a short time. Your sign-in email has not changed. You can ask for the change again from your account.",
    noneTitle: "Confirm your new email",
    none: "Open this page with the link in the email we sent to your new address.",
  },
} as const;

/**
 * The page a confirmation email opens: for a new account's email (`verify`),
 * or for a changed sign-in email (`change`). The token is taken out of the
 * address as soon as the page has read it, and sent to the backend once.
 */
export function EmailLink({ kind }: { kind: Kind }) {
  const ids = useId();
  const say = words[kind];
  const session = useSession();
  const [outcome, setOutcome] = useState<Outcome>("asking");
  const [waitMinutes, setWaitMinutes] = useState<number>();
  const sent = useRef(false);

  useEffect(() => {
    // Once, whatever React does with the effect: a link works once.
    if (sent.current) return;
    sent.current = true;
    const url = new URL(window.location.href);
    const token = tokenFrom(url.searchParams.get("token"));
    if (url.searchParams.has("token")) {
      url.searchParams.delete("token");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
    if (!token) {
      setOutcome("none");
      return;
    }
    (kind === "verify" ? verifyEmail : confirmEmail)({ token }).then(
      () => setOutcome("done"),
      (thrown) => {
        if (thrown instanceof ApiProblem && thrown.status === 429) {
          setWaitMinutes(
            Math.max(1, Math.ceil((thrown.retryAfter ?? 60) / 60)),
          );
          setOutcome("wait");
        } else if (
          thrown instanceof ApiProblem &&
          [400, 404, 410, 422].includes(thrown.status)
        )
          setOutcome("old");
        else setOutcome("failed");
      },
    );
  }, [kind]);

  if (outcome === "asking")
    return (
      <section className={card} aria-busy="true">
        <p role="status" className="m-0 text-quiet">
          {say.asking}
        </p>
      </section>
    );

  if (outcome === "done")
    return (
      <section aria-labelledby={`${ids}-title`} className={card}>
        <h1 id={`${ids}-title`} className="sf-h m-0 text-[32px]">
          {say.doneTitle}
        </h1>
        <p role="status" className="m-0">
          {say.done}
        </p>
        {kind === "verify" && session.status === "signedIn" ? (
          <Link href={accountHref} className={primary}>
            Go to your account
          </Link>
        ) : (
          <Link href={signInHref} className={primary}>
            Sign in
          </Link>
        )}
        <Link href={pages.menu} className="justify-self-center font-semibold">
          See the menu
        </Link>
      </section>
    );

  const title =
    outcome === "old"
      ? say.oldTitle
      : outcome === "none"
        ? say.noneTitle
        : outcome === "wait"
          ? "Too many tries"
          : "We could not confirm it just now";
  const text =
    outcome === "old"
      ? say.old
      : outcome === "none"
        ? say.none
        : outcome === "wait"
          ? `Please wait ${waitMinutes === 1 ? "a minute" : `${waitMinutes} minutes`}, then open the link in your email again.`
          : "Something went wrong on our side. Please open the link in your email again in a moment.";
  return (
    <section aria-labelledby={`${ids}-title`} className={card}>
      <h1 id={`${ids}-title`} className="sf-h m-0 text-[32px]">
        {title}
      </h1>
      <p role={outcome === "none" ? undefined : "alert"} className="m-0">
        {text}
      </p>
      {(outcome === "old" || outcome === "none") &&
        (kind === "verify" ? (
          <NewLink />
        ) : (
          <Link
            href={`${signInHref}?next=${encodeURIComponent(accountHref)}`}
            className={primary}
          >
            Go to your account
          </Link>
        ))}
      <Link href={pages.menu} className="justify-self-center font-semibold">
        See the menu
      </Link>
    </section>
  );
}

/**
 * Offers a new confirmation link. The backend sends one only to the
 * signed-in customer's own address, so a guest signs in first and comes back.
 */
function NewLink() {
  const session = useSession();
  const [state, setState] = useState<"idle" | "busy" | "sent" | "failed">(
    "idle",
  );
  if (session.status === "loading") return null;
  if (session.status !== "signedIn")
    return (
      <Link
        href={`${signInHref}?next=${encodeURIComponent("/verify-email")}`}
        className={primary}
      >
        Sign in to send a new link
      </Link>
    );
  if (session.profile.emailVerified)
    return (
      <p role="status" className="m-0 font-semibold">
        Your email address is already confirmed.
      </p>
    );
  async function send() {
    setState("busy");
    try {
      await resendVerification();
      setState("sent");
    } catch {
      setState("failed");
    }
  }
  return (
    <>
      <p role="status" className="m-0 font-semibold empty:hidden">
        {state === "sent" &&
          `A new link is on its way to ${session.profile.email ?? "your email address"}.`}
        {state === "failed" &&
          "We could not send it just now. Please try again in a moment."}
      </p>
      <button
        type="button"
        disabled={state === "busy"}
        onClick={() => void send()}
        className={primary}
      >
        {state === "busy"
          ? "Sending…"
          : state === "sent"
            ? "Send it again"
            : "Send a new link"}
      </button>
    </>
  );
}

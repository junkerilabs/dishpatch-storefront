"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { register } from "@/api/generated/endpoints/sign-in-controller/sign-in-controller";
import { signIn, useSession } from "@/api/session";
import { pages } from "@/storefront/site/pages";
import { type AuthProblem, authProblem, returnPath } from "./auth-problems";

const input =
  "min-h-[50px] w-full rounded-button border border-line bg-page px-3.5 text-[16px] text-ink aria-[invalid=true]:border-destructive";
const label = "grid gap-1.5 font-bold text-[14px]";
const errorText = "m-0 font-semibold text-[14px] text-destructive";
const card =
  "mx-auto grid w-full max-w-[480px] gap-4 rounded-panel border border-line bg-card p-[clamp(20px,3cqi,30px)]";
const aside = "m-0 text-center text-quiet";
const asideLink = "font-bold text-ink underline";
const primary =
  "sf-btn w-full cursor-pointer justify-center border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60";

export type AuthProps = {
  legal?: { termsUrl?: string; privacyUrl?: string };
  turnstileSiteKey?: string;
};

/** A password field whose letters can be shown. */
function Password({
  id,
  autoComplete,
  problem,
  hint,
}: {
  id: string;
  autoComplete: "current-password" | "new-password";
  problem?: string;
  hint?: string;
}) {
  const [shown, setShown] = useState(false);
  const says = [hint && `${id}-hint`, problem && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={label}>
      <label htmlFor={id}>Password</label>
      <div className="relative">
        <input
          id={id}
          name="password"
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          required
          minLength={autoComplete === "new-password" ? 8 : undefined}
          aria-invalid={problem ? true : undefined}
          aria-describedby={says || undefined}
          className={`${input} pr-[84px]`}
        />
        <button
          type="button"
          aria-pressed={shown}
          aria-label="Show password"
          onClick={() => setShown((now) => !now)}
          className="absolute inset-y-0 right-0 min-w-[72px] cursor-pointer rounded-button border-0 bg-transparent px-3.5 font-bold text-[14px] text-ink"
        >
          {shown ? "Hide" : "Show"}
        </button>
      </div>
      {hint && (
        <p id={`${id}-hint`} className="m-0 font-normal text-[14px] text-quiet">
          {hint}
        </p>
      )}
      {problem && (
        <p id={`${id}-error`} className={errorText}>
          {problem}
        </p>
      )}
    </div>
  );
}

function Problem({ problem }: { problem: AuthProblem | undefined }) {
  if (!problem || problem.field) return null;
  return (
    <p
      role="alert"
      className="m-0 rounded-[calc(var(--sf-r)*0.5)] border border-destructive px-3.5 py-2.5 font-semibold"
    >
      {problem.text}
      {problem.requestId && (
        <span className="block font-normal text-[13px] text-quiet">
          Reference {problem.requestId}
        </span>
      )}
    </p>
  );
}

/**
 * Where the guest goes back to, and the other page's address carrying the
 * same place on. Someone already signed in has no business on either page.
 */
function useReturn(other: string | undefined) {
  const router = useRouter();
  const next = returnPath(useSearchParams().get("next"));
  const signedIn = useSession().status === "signedIn";
  useEffect(() => {
    if (signedIn) router.replace(next);
  }, [signedIn, next, router]);
  return {
    next,
    goBack: () => router.replace(next),
    otherHref:
      other &&
      (next === "/" ? other : `${other}?next=${encodeURIComponent(next)}`),
  };
}

function OrderAsGuest() {
  return (
    <p className={`${aside} border-line border-t pt-4`}>
      In a hurry?{" "}
      <Link href={pages.menu} className={asideLink}>
        Order as a guest
      </Link>
    </p>
  );
}

/**
 * Signing in, on its own page. Afterwards the guest goes back to where they
 * came from; the cart stays, because it is kept in the browser.
 */
export function SignIn({ turnstileSiteKey }: AuthProps) {
  const ids = useId();
  const { goBack, otherHref } = useReturn(pages.register);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<AuthProblem>();
  const [askBot, setAskBot] = useState(false);
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setProblem(undefined);
    try {
      await signIn(
        {
          email: String(form.get("email")).trim(),
          password: String(form.get("password")),
        },
        botToken,
      );
      goBack();
    } catch (thrown) {
      const next = authProblem(thrown, "signIn");
      setProblem(next);
      if (next.botCheck) setAskBot(true);
      // A bot check's token works once.
      setBotToken(undefined);
      botCheck.current?.reset();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      method="post"
      onSubmit={submit}
      aria-labelledby={`${ids}-title`}
      className={card}
    >
      <h1 id={`${ids}-title`} className="sf-h m-0 text-[32px]">
        Sign in
      </h1>
      <Problem problem={problem} />
      <div className={label}>
        <label htmlFor={`${ids}-email`}>Email</label>
        <input
          id={`${ids}-email`}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          className={input}
        />
      </div>
      <Password
        id={`${ids}-password`}
        autoComplete="current-password"
        problem={problem?.field === "password" ? problem.text : undefined}
      />
      {pages.forgotPassword && (
        <Link
          href={pages.forgotPassword}
          className="justify-self-start font-semibold text-[15px]"
        >
          Forgot password?
        </Link>
      )}
      {askBot && turnstileSiteKey && (
        <Turnstile
          ref={botCheck}
          siteKey={turnstileSiteKey}
          onSuccess={setBotToken}
        />
      )}
      <button type="submit" disabled={busy} className={primary}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      {otherHref && (
        <p className={aside}>
          New here?{" "}
          <Link href={otherHref} className={asideLink}>
            Create an account
          </Link>
        </p>
      )}
      <OrderAsGuest />
    </form>
  );
}

/** Creating an account, on its own page. */
export function Register({ legal, turnstileSiteKey }: AuthProps) {
  const ids = useId();
  const { otherHref } = useReturn(pages.signIn);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<AuthProblem>();
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance | null>(null);
  const [sentTo, setSentTo] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    setBusy(true);
    setProblem(undefined);
    try {
      await register(
        {
          name: String(form.get("name")).trim(),
          email,
          password: String(form.get("password")),
        },
        botToken ? { "X-Turnstile-Token": botToken } : undefined,
      );
      // The same answer for a new address and one already in use, as the
      // backend gives: nobody learns here who has an account.
      setSentTo(email);
    } catch (thrown) {
      setProblem(authProblem(thrown, "register"));
      setBotToken(undefined);
      botCheck.current?.reset();
    } finally {
      setBusy(false);
    }
  }

  const fieldProblem = (field: AuthProblem["field"]) =>
    problem && problem.field === field ? problem.text : undefined;
  const signInLink = otherHref && (
    <Link href={otherHref} className={asideLink}>
      Sign in
    </Link>
  );

  if (sentTo)
    return (
      <section aria-labelledby={`${ids}-sent`} className={card}>
        <h1 id={`${ids}-sent`} className="sf-h m-0 text-[32px]">
          Check your email
        </h1>
        <p role="status" className="m-0">
          We sent a link to <b>{sentTo}</b>. Open it to confirm your email
          address, then sign in.
        </p>
        <p className="m-0 text-quiet">
          If you already have an account with this address, sign in, or reset
          your password.
        </p>
        {signInLink && <p className="m-0">{signInLink}</p>}
      </section>
    );

  return (
    <form
      method="post"
      onSubmit={submit}
      aria-labelledby={`${ids}-title`}
      className={card}
    >
      <h1 id={`${ids}-title`} className="sf-h m-0 text-[32px]">
        Create an account
      </h1>
      <Problem problem={problem} />
      <div className={label}>
        <label htmlFor={`${ids}-name`}>Full name</label>
        <input
          id={`${ids}-name`}
          name="name"
          autoComplete="name"
          required
          maxLength={120}
          aria-invalid={fieldProblem("name") ? true : undefined}
          aria-describedby={
            fieldProblem("name") ? `${ids}-name-error` : undefined
          }
          className={input}
        />
        {fieldProblem("name") && (
          <p id={`${ids}-name-error`} className={errorText}>
            {fieldProblem("name")}
          </p>
        )}
      </div>
      <div className={label}>
        <label htmlFor={`${ids}-email`}>Email</label>
        <input
          id={`${ids}-email`}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          aria-invalid={fieldProblem("email") ? true : undefined}
          aria-describedby={
            fieldProblem("email") ? `${ids}-email-error` : undefined
          }
          className={input}
        />
        {fieldProblem("email") && (
          <p id={`${ids}-email-error`} className={errorText}>
            {fieldProblem("email")}
          </p>
        )}
      </div>
      <Password
        id={`${ids}-password`}
        autoComplete="new-password"
        hint="At least 8 characters."
        problem={fieldProblem("password")}
      />
      {turnstileSiteKey && (
        <Turnstile
          ref={botCheck}
          siteKey={turnstileSiteKey}
          onSuccess={setBotToken}
        />
      )}
      <button type="submit" disabled={busy} className={primary}>
        {busy ? "Creating your account…" : "Create account"}
      </button>
      {(legal?.termsUrl || legal?.privacyUrl) && (
        <p className="m-0 text-[14px] text-quiet">
          By creating an account you agree to our{" "}
          {legal.termsUrl && <a href={legal.termsUrl}>Terms</a>}
          {legal.termsUrl && legal.privacyUrl && " and "}
          {legal.privacyUrl && <a href={legal.privacyUrl}>Privacy policy</a>}.
        </p>
      )}
      {signInLink && <p className={aside}>Have an account? {signInLink}</p>}
      <OrderAsGuest />
    </form>
  );
}

"use client";

import type { TurnstileInstance } from "@marsidev/react-turnstile";
import Link from "next/link";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import {
  forgotPassword,
  resetPassword,
} from "@/api/generated/endpoints/sign-in-controller/sign-in-controller";
import { ApiProblem } from "@/api/http";
import { BotCheck } from "@/components/bot-check";
import { input } from "@/storefront/fields";
import { pages } from "@/storefront/site/pages";
import { type AuthProblem, authProblem } from "./auth-problems";

const label = "grid gap-1.5 font-bold text-[14px]";
const errorText = "m-0 font-semibold text-[14px] text-destructive";
const card =
  "mx-auto grid w-full max-w-[480px] grid-cols-[minmax(0,1fr)] gap-4 rounded-panel border border-line bg-card p-[clamp(20px,3cqi,30px)]";
const primary =
  "sf-btn w-full cursor-pointer justify-center border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60";
const signInHref = pages.signIn ?? "/";

function Alert({ problem }: { problem: AuthProblem | undefined }) {
  if (!problem || problem.field) return null;
  return (
    <p
      role="alert"
      className="m-0 rounded-[calc(var(--sf-r)*0.5)] border border-destructive px-3.5 py-2.5 font-semibold"
    >
      {problem.text}
    </p>
  );
}

/** Asks for a reset link. The answer is the same whoever the address is. */
export function ForgotPassword({
  turnstileSiteKey,
}: {
  turnstileSiteKey?: string;
}) {
  const ids = useId();
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string>();
  const [problem, setProblem] = useState<AuthProblem>();
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance | null>(null);

  async function send(email: string) {
    if (busy) return;
    setBusy(true);
    setProblem(undefined);
    try {
      await forgotPassword(
        { email },
        botToken ? { "X-Turnstile-Token": botToken } : undefined,
      );
      setSentTo(email);
    } catch (thrown) {
      setProblem(authProblem(thrown, "signIn"));
    } finally {
      // A bot check's token works once.
      setBotToken(undefined);
      botCheck.current?.reset();
      setBusy(false);
    }
  }
  const check = turnstileSiteKey && (
    <BotCheck
      ref={botCheck}
      siteKey={turnstileSiteKey}
      options={{ action: "password-forgot" }}
      onSuccess={setBotToken}
      onExpire={() => setBotToken(undefined)}
    />
  );

  if (sentTo)
    return (
      <section aria-labelledby={`${ids}-sent`} className={card}>
        <h1 id={`${ids}-sent`} className="sf-h m-0 text-[32px]">
          Check your email
        </h1>
        <p role="status" className="m-0">
          If an account exists for <b>{sentTo}</b>, a reset link is on its way.
          It works once, and for a short time.
        </p>
        <Alert problem={problem} />
        {check}
        <p className="m-0 text-quiet">
          Nothing after a few minutes?{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => void send(sentTo)}
            className="cursor-pointer border-0 bg-transparent p-0 font-bold text-ink underline disabled:opacity-60"
          >
            {busy ? "Sending…" : "Send it again"}
          </button>
        </p>
        <Link href={signInHref} className="font-semibold">
          Back to sign in
        </Link>
      </section>
    );

  return (
    <form
      method="post"
      aria-labelledby={`${ids}-ask`}
      className={card}
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        void send(
          String(new FormData(event.currentTarget).get("email")).trim(),
        );
      }}
    >
      <h1 id={`${ids}-ask`} className="sf-h m-0 text-[32px]">
        Forgot your password?
      </h1>
      <p className="m-0 text-quiet">
        Enter the email you signed up with and we will send a link to choose a
        new one.
      </p>
      <Alert problem={problem} />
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
      {check}
      <button type="submit" disabled={busy} className={primary}>
        {busy ? "Sending…" : "Send reset link"}
      </button>
      <Link href={signInHref} className="justify-self-center font-semibold">
        Back to sign in
      </Link>
    </form>
  );
}

/**
 * Chooses a new password with the token from the reset email. The token is
 * taken out of the address as soon as the page has read it, so it does not
 * stay in the history, a screenshot or a copied link.
 */
export function ChooseNewPassword() {
  const ids = useId();
  const [token, setToken] = useState<string | null>();
  useEffect(() => {
    const url = new URL(window.location.href);
    setToken(url.searchParams.get("token"));
    if (url.searchParams.has("token")) {
      url.searchParams.delete("token");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }, []);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [old, setOld] = useState(false);
  const [problem, setProblem] = useState<AuthProblem>();
  const [shown, setShown] = useState(false);

  if (token === undefined) return null;
  if (done)
    return (
      <section aria-labelledby={`${ids}-done`} className={card}>
        <h1 id={`${ids}-done`} className="sf-h m-0 text-[32px]">
          Password changed
        </h1>
        <p role="status" className="m-0">
          You are signed out everywhere. Sign in with your new password.
        </p>
        <Link href={signInHref} className={`${primary} no-underline`}>
          Sign in
        </Link>
        <p className="m-0 text-[14px] text-quiet">
          Work here? <a href="/admin">Sign in to the restaurant admin</a>
        </p>
      </section>
    );
  if (!token || old)
    return (
      <section aria-labelledby={`${ids}-old`} className={card}>
        <h1 id={`${ids}-old`} className="sf-h m-0 text-[32px]">
          This link no longer works
        </h1>
        <p role="alert" className="m-0">
          A reset link works once, and for a short time. Ask for a new one.
        </p>
        <Link
          href={pages.forgotPassword ?? signInHref}
          className={`${primary} no-underline`}
        >
          Send a new link
        </Link>
      </section>
    );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !token) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password !== String(form.get("again"))) {
      setProblem({
        text: "The two passwords are not the same.",
        field: "password",
      });
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      await resetPassword({ token, password });
      setDone(true);
    } catch (thrown) {
      if (thrown instanceof ApiProblem && thrown.code === "INVALID_RESET_TOKEN")
        setOld(true);
      else setProblem(authProblem(thrown, "register"));
    } finally {
      setBusy(false);
    }
  }
  const fieldProblem = problem?.field ? problem.text : undefined;

  return (
    <form
      method="post"
      onSubmit={submit}
      aria-labelledby={`${ids}-new`}
      className={card}
    >
      <h1 id={`${ids}-new`} className="sf-h m-0 text-[32px]">
        Choose a new password
      </h1>
      <Alert problem={problem} />
      <div className={label}>
        <label htmlFor={`${ids}-password`}>New password</label>
        <div className="relative">
          <input
            id={`${ids}-password`}
            name="password"
            type={shown ? "text" : "password"}
            autoComplete="new-password"
            required
            minLength={8}
            aria-invalid={fieldProblem ? true : undefined}
            aria-describedby={`${ids}-hint${fieldProblem ? ` ${ids}-error` : ""}`}
            className={`${input} pr-[84px]`}
          />
          <button
            type="button"
            aria-pressed={shown}
            aria-label="Show passwords"
            onClick={() => setShown((now) => !now)}
            className="absolute inset-y-0 right-0 min-w-[72px] cursor-pointer rounded-button border-0 bg-transparent px-3.5 font-bold text-[14px] text-ink"
          >
            {shown ? "Hide" : "Show"}
          </button>
        </div>
        <p
          id={`${ids}-hint`}
          className="m-0 font-normal text-[14px] text-quiet"
        >
          At least 8 characters.
        </p>
      </div>
      <div className={label}>
        <label htmlFor={`${ids}-again`}>Type it again</label>
        <input
          id={`${ids}-again`}
          name="again"
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          required
          aria-invalid={fieldProblem ? true : undefined}
          className={input}
        />
        {fieldProblem && (
          <p id={`${ids}-error`} role="alert" className={errorText}>
            {fieldProblem}
          </p>
        )}
      </div>
      <button type="submit" disabled={busy} className={primary}>
        {busy ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}

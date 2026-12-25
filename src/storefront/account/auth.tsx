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
const panel =
  "grid min-w-0 flex-[1_1_320px] content-start gap-4 rounded-panel bg-card p-[clamp(20px,3cqi,30px)]";
const primary =
  "sf-btn w-full cursor-pointer justify-center border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60";

export type AuthProps = {
  restaurant: string;
  /** Whether the restaurant has a rewards programme to mention. */
  rewards?: boolean;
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
 * Sign in and create an account, side by side. After signing in the guest
 * goes back to where they came from; the cart stays, because it is kept in
 * the browser.
 */
export function Auth({
  restaurant,
  rewards,
  legal,
  turnstileSiteKey,
}: AuthProps) {
  const ids = useId();
  const router = useRouter();
  const next = returnPath(useSearchParams().get("next"));
  const session = useSession();

  // Someone already signed in has no business here.
  const signedIn = session.status === "signedIn";
  useEffect(() => {
    if (signedIn) router.replace(next);
  }, [signedIn, next, router]);

  const [busy, setBusy] = useState<"signIn" | "register">();
  const [signInProblem, setSignInProblem] = useState<AuthProblem>();
  const [registerProblem, setRegisterProblem] = useState<AuthProblem>();
  const [askBot, setAskBot] = useState(false);
  const [signInBot, setSignInBot] = useState<string>();
  const [registerBot, setRegisterBot] = useState<string>();
  const signInCheck = useRef<TurnstileInstance | null>(null);
  const registerCheck = useRef<TurnstileInstance | null>(null);
  const [sentTo, setSentTo] = useState<string>();

  async function submitSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy("signIn");
    setSignInProblem(undefined);
    try {
      await signIn(
        {
          email: String(form.get("email")).trim(),
          password: String(form.get("password")),
        },
        signInBot,
      );
      router.replace(next);
    } catch (thrown) {
      const problem = authProblem(thrown, "signIn");
      setSignInProblem(problem);
      if (problem.botCheck) setAskBot(true);
      // A bot check's token works once.
      setSignInBot(undefined);
      signInCheck.current?.reset();
    } finally {
      setBusy(undefined);
    }
  }

  async function submitRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    setBusy("register");
    setRegisterProblem(undefined);
    try {
      await register(
        {
          name: String(form.get("name")).trim(),
          email,
          password: String(form.get("password")),
        },
        registerBot ? { "X-Turnstile-Token": registerBot } : undefined,
      );
      // The same answer for a new address and one already in use, as the
      // backend gives: nobody learns here who has an account.
      setSentTo(email);
    } catch (thrown) {
      setRegisterProblem(authProblem(thrown, "register"));
      setRegisterBot(undefined);
      registerCheck.current?.reset();
    } finally {
      setBusy(undefined);
    }
  }

  const fieldProblem = (
    problem: AuthProblem | undefined,
    field: AuthProblem["field"],
  ) => (problem && problem.field === field ? problem.text : undefined);
  const benefits = [
    ...(rewards ? ["Earn rewards on what you order"] : []),
    "See your past orders and order again",
    "Check out faster with your saved details",
  ];

  return (
    <div className="mx-auto grid max-w-[1040px] gap-8">
      <div className="grid justify-items-center gap-3 text-center">
        <h1 className="sf-h m-0 text-(length:--sf-h2)">
          Welcome to {restaurant}
        </h1>
        <p className="m-0 max-w-[560px] text-[18px] text-quiet">
          Sign in to see your orders, or create an account in under a minute.
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-[clamp(20px,3cqi,32px)]">
        <form
          method="post"
          onSubmit={submitSignIn}
          aria-labelledby={`${ids}-in`}
          className={`${panel} border border-line`}
        >
          <h2 id={`${ids}-in`} className="sf-h m-0 text-[32px]">
            Sign in
          </h2>
          <Problem problem={signInProblem} />
          <div className={label}>
            <label htmlFor={`${ids}-in-email`}>Email</label>
            <input
              id={`${ids}-in-email`}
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
            id={`${ids}-in-password`}
            autoComplete="current-password"
            problem={fieldProblem(signInProblem, "password")}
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
              ref={signInCheck}
              siteKey={turnstileSiteKey}
              onSuccess={setSignInBot}
            />
          )}
          <button
            type="submit"
            disabled={busy !== undefined}
            className={primary}
          >
            {busy === "signIn" ? "Signing in…" : "Sign in"}
          </button>
          <p className="m-0 border-line border-t pt-4 text-center text-quiet">
            In a hurry?{" "}
            <Link href={pages.menu} className="font-bold text-ink underline">
              Order as a guest
            </Link>
          </p>
        </form>

        {sentTo ? (
          <section
            aria-labelledby={`${ids}-sent`}
            className={`${panel} border-2 border-brand`}
          >
            <h2 id={`${ids}-sent`} className="sf-h m-0 text-[26px]">
              Check your email
            </h2>
            <p role="status" className="m-0">
              We sent a link to <b>{sentTo}</b>. Open it to confirm your email
              address, then sign in here.
            </p>
            <p className="m-0 text-quiet">
              If you already have an account with this address, sign in, or
              reset your password.
            </p>
          </section>
        ) : (
          <form
            method="post"
            onSubmit={submitRegister}
            aria-labelledby={`${ids}-new`}
            className={`${panel} border-2 border-brand`}
          >
            <h2 id={`${ids}-new`} className="sf-h m-0 text-[32px]">
              Create an account
            </h2>
            <ul className="m-0 grid list-none gap-1.5 p-0 text-quiet">
              {benefits.map((benefit) => (
                <li
                  key={benefit}
                  className="flex items-center gap-2.5 font-semibold text-ink"
                >
                  <span
                    aria-hidden
                    className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand font-bold text-[13px] text-on-brand"
                  >
                    ✓
                  </span>
                  {benefit}
                </li>
              ))}
            </ul>
            <Problem problem={registerProblem} />
            <div className={label}>
              <label htmlFor={`${ids}-name`}>Full name</label>
              <input
                id={`${ids}-name`}
                name="name"
                autoComplete="name"
                required
                maxLength={120}
                aria-invalid={
                  fieldProblem(registerProblem, "name") ? true : undefined
                }
                className={input}
              />
              {fieldProblem(registerProblem, "name") && (
                <p className={errorText}>
                  {fieldProblem(registerProblem, "name")}
                </p>
              )}
            </div>
            <div className={label}>
              <label htmlFor={`${ids}-new-email`}>Email</label>
              <input
                id={`${ids}-new-email`}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                required
                aria-invalid={
                  fieldProblem(registerProblem, "email") ? true : undefined
                }
                className={input}
              />
              {fieldProblem(registerProblem, "email") && (
                <p className={errorText}>
                  {fieldProblem(registerProblem, "email")}
                </p>
              )}
            </div>
            <Password
              id={`${ids}-new-password`}
              autoComplete="new-password"
              hint="At least 8 characters."
              problem={fieldProblem(registerProblem, "password")}
            />
            <p className="m-0 text-[14px] text-quiet">
              We email you a link to confirm your address. Ordering while signed
              in, saved addresses and rewards need it. You can still order as a
              guest without it.
            </p>
            {turnstileSiteKey && (
              <Turnstile
                ref={registerCheck}
                siteKey={turnstileSiteKey}
                onSuccess={setRegisterBot}
              />
            )}
            <button
              type="submit"
              disabled={busy !== undefined}
              className={primary}
            >
              {busy === "register"
                ? "Creating your account…"
                : "Create account"}
            </button>
            {(legal?.termsUrl || legal?.privacyUrl) && (
              <p className="m-0 text-[14px] text-quiet">
                By creating an account you agree to our{" "}
                {legal.termsUrl && <a href={legal.termsUrl}>Terms</a>}
                {legal.termsUrl && legal.privacyUrl && " and "}
                {legal.privacyUrl && (
                  <a href={legal.privacyUrl}>Privacy policy</a>
                )}
                .
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

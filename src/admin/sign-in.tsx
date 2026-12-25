"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { forgotPassword } from "@/api/generated/endpoints/sign-in-controller/sign-in-controller";
import { signIn } from "@/api/session";
import { Button, LinkButton } from "@/components/admin/button";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { CardTitle, Eyebrow } from "./sign-in-frame";
import {
  type SignInProblem,
  signInProblem,
  waitMessage,
} from "./sign-in-problems";

/**
 * The time, ticking while a wait runs, so the message counts down and the
 * button comes back. Never earlier than the moment the wait began.
 */
function useNow(problem: SignInProblem | undefined) {
  const since =
    problem?.kind === "wait" && problem.until !== undefined
      ? problem.at
      : undefined;
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (since === undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  return Math.max(now, since ?? 0);
}

function BotCheck({
  siteKey,
  onToken,
  ref,
}: {
  siteKey: string;
  onToken: (token: string | undefined) => void;
  ref: React.Ref<TurnstileInstance | null>;
}) {
  return (
    <Turnstile
      ref={ref}
      siteKey={siteKey}
      onSuccess={onToken}
      onExpire={() => onToken(undefined)}
      onError={() => onToken(undefined)}
    />
  );
}

/**
 * Email and password for the restaurant's own people. A wrong email and a
 * wrong password get the same words, so the page never tells whether an
 * account exists.
 */
export function SignIn({
  restaurant,
  turnstileSiteKey,
  ended = false,
}: {
  restaurant: string;
  turnstileSiteKey?: string;
  /** The session ended while they were working. */
  ended?: boolean;
}) {
  const [step, setStep] = useState<"signIn" | "forgot">("signIn");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<SignInProblem>();
  const [askBot, setAskBot] = useState(false);
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance | null>(null);
  const passwordInput = useRef<HTMLInputElement>(null);

  const waitUntil = problem?.kind === "wait" ? problem.until : undefined;
  const now = useNow(problem);
  const waiting = waitUntil !== undefined && waitUntil > now;

  if (step === "forgot")
    return (
      <ForgotPassword
        restaurant={restaurant}
        turnstileSiteKey={turnstileSiteKey}
        email={email}
        onBack={() => setStep("signIn")}
      />
    );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || waiting) return;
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
    } catch (thrown) {
      const next = signInProblem(thrown);
      setProblem(next);
      if (next.kind === "botCheck") setAskBot(true);
      // A bot check's token works once.
      setBotToken(undefined);
      botCheck.current?.reset();
      if (next.kind === "credentials") passwordInput.current?.select();
    } finally {
      setBusy(false);
    }
  }

  const needsBot = askBot && turnstileSiteKey !== undefined;
  return (
    <>
      <Eyebrow>Restaurant admin</Eyebrow>
      <CardTitle>Sign in to {restaurant}</CardTitle>
      {ended && !problem ? (
        <Notice tone="info">
          <p className="font-semibold">
            Your session has ended. Sign in again to carry on where you were.
          </p>
        </Notice>
      ) : null}
      {problem?.kind === "wait" ? (
        <Notice quiet tone="warn" className="font-semibold">
          <p role="alert">{waitMessage(problem.until, now)}</p>
        </Notice>
      ) : null}
      {problem?.kind === "other" ? (
        <Notice requestId={problem.requestId}>
          <p className="font-semibold">{problem.text}</p>
        </Notice>
      ) : null}
      <form
        // If the page's script has not started yet, the browser sends the
        // form itself. As a POST, the password never lands in the address.
        method="post"
        onSubmit={submit}
        aria-label="Sign in"
        noValidate
        className="grid gap-4"
      >
        <Field label="Email">
          {(props) => (
            <Input
              {...props}
              name="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          )}
        </Field>
        <Field
          label="Password"
          error={problem?.kind === "credentials" ? problem.text : undefined}
        >
          {(props) => (
            <Input
              {...props}
              ref={passwordInput}
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          )}
        </Field>
        {needsBot ? (
          <div className="grid gap-1.5">
            <p
              role={problem?.kind === "botCheck" ? "alert" : undefined}
              className="text-[13px] font-semibold"
            >
              {(problem?.kind === "botCheck" && problem.text) ||
                "One more step: confirm you are a person, then sign in."}
            </p>
            <BotCheck
              ref={botCheck}
              siteKey={turnstileSiteKey}
              onToken={setBotToken}
            />
          </div>
        ) : null}
        {askBot && !turnstileSiteKey ? (
          <Notice>
            <p className="font-semibold">
              Sign-in needs a check this site cannot show right now. Try again
              later.
            </p>
          </Notice>
        ) : null}
        <Button
          type="submit"
          variant="primary"
          busy={busy}
          disabled={waiting || (needsBot && !botToken)}
        >
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <LinkButton
        className="-my-2.5 justify-self-start"
        onClick={() => setStep("forgot")}
      >
        Forgot your password?
      </LinkButton>
    </>
  );
}

/**
 * Asks for the email and sends a reset link. The answer is the same whether
 * or not the email has an account.
 */
function ForgotPassword({
  restaurant,
  turnstileSiteKey,
  email: startEmail,
  onBack,
}: {
  restaurant: string;
  turnstileSiteKey?: string;
  email: string;
  onBack: () => void;
}) {
  const [email, setEmail] = useState(startEmail);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<SignInProblem>();
  const [fieldError, setFieldError] = useState<string>();
  const [askBot, setAskBot] = useState(false);
  const [botToken, setBotToken] = useState<string>();
  const botCheck = useRef<TurnstileInstance | null>(null);
  const waitUntil = problem?.kind === "wait" ? problem.until : undefined;
  const now = useNow(problem);
  const waiting = waitUntil !== undefined && waitUntil > now;

  if (sent)
    return (
      <>
        <Eyebrow>Restaurant admin</Eyebrow>
        <CardTitle>Check your email</CardTitle>
        <p role="status">
          If {email.trim()} has a staff account at {restaurant}, we have sent it
          a link to choose a new password. The link works once.
        </p>
        <Button variant="dark" onClick={onBack}>
          Back to sign in
        </Button>
      </>
    );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || waiting) return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError("Enter your email address.");
      return;
    }
    setFieldError(undefined);
    setBusy(true);
    setProblem(undefined);
    try {
      await forgotPassword(
        { email: email.trim() },
        botToken ? { "X-Turnstile-Token": botToken } : undefined,
      );
      setSent(true);
    } catch (thrown) {
      const next = signInProblem(thrown);
      // Nothing here may tell whether the email has an account.
      setProblem(
        next.kind === "credentials"
          ? { kind: "other", text: "The link could not be sent. Try again." }
          : next,
      );
      if (next.kind === "botCheck") setAskBot(true);
      setBotToken(undefined);
      botCheck.current?.reset();
    } finally {
      setBusy(false);
    }
  }

  const needsBot = askBot && turnstileSiteKey !== undefined;
  return (
    <>
      <Eyebrow>Restaurant admin</Eyebrow>
      <CardTitle>Reset your password</CardTitle>
      <p className="text-ink2">
        Enter the email you sign in with. We will send it a link to choose a new
        password.
      </p>
      {problem?.kind === "wait" ? (
        <Notice quiet tone="warn">
          <p role="alert" className="font-semibold">
            {waitMessage(problem.until, now)}
          </p>
        </Notice>
      ) : null}
      {problem?.kind === "other" ? (
        <Notice requestId={problem.requestId}>
          <p className="font-semibold">{problem.text}</p>
        </Notice>
      ) : null}
      <form
        // If the page's script has not started yet, the browser sends the
        // form itself. As a POST, the password never lands in the address.
        method="post"
        onSubmit={submit}
        aria-label="Reset your password"
        noValidate
        className="grid gap-4"
      >
        <Field label="Email" error={fieldError}>
          {(props) => (
            <Input
              {...props}
              name="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          )}
        </Field>
        {needsBot ? (
          <div className="grid gap-1.5">
            <p className="text-[13px] font-semibold">
              {(problem?.kind === "botCheck" && problem.text) ||
                "One more step: confirm you are a person, then send the link."}
            </p>
            <BotCheck
              ref={botCheck}
              siteKey={turnstileSiteKey}
              onToken={setBotToken}
            />
          </div>
        ) : null}
        <Button
          type="submit"
          variant="primary"
          busy={busy}
          disabled={waiting || (needsBot && !botToken)}
        >
          {busy ? "Sending…" : "Send the link"}
        </Button>
      </form>
      <LinkButton className="-my-2.5 justify-self-start" onClick={onBack}>
        Back to sign in
      </LinkButton>
    </>
  );
}

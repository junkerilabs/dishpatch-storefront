"use client";

import { type FormEvent, useEffect, useState } from "react";
import { resetPassword } from "@/api/generated/endpoints/sign-in-controller/sign-in-controller";
import { ApiProblem } from "@/api/http";
import { Button, buttonClass } from "@/components/admin/button";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { CardTitle, Eyebrow } from "./sign-in-frame";
import { signInProblem, waitMessage } from "./sign-in-problems";

/** The backend's reasons for refusing a new password, in plain words. */
function passwordProblem(error: unknown): string | undefined {
  if (!(error instanceof ApiProblem)) return undefined;
  if (error.code === "PASSWORD_TOO_SHORT")
    return "That password is too short. Use at least 8 characters.";
  if (error.code === "PASSWORD_TOO_LONG") return "That password is too long.";
  if (error.code === "PASSWORD_COMPROMISED")
    return "That password has appeared in a known leak, so it is not safe. Choose another.";
  if (error.code === "VALIDATION_FAILED")
    return error.errors[0]?.message ?? "That password was not accepted.";
  return undefined;
}

const words = {
  reset: {
    eyebrow: "Restaurant admin",
    title: () => "Choose a new password",
    intro: undefined as string | undefined,
    label: "Choose a new password",
    save: "Save the new password",
    doneTitle: "Password changed",
    done: "You are signed out everywhere. Sign in with your new password.",
    doneLink: "Sign in",
    oldTitle: "This link no longer works",
    old: "A reset link works once and for a short time. Ask for a new one from the sign-in page.",
  },
  invite: {
    eyebrow: "Staff invitation",
    title: (restaurant?: string) =>
      restaurant ? `Join ${restaurant}` : "Join the team",
    intro:
      "Choose a password to finish your account. You will sign in with the email address this invitation was sent to.",
    label: "Choose a password",
    save: "Save password and continue",
    doneTitle: "You are all set",
    done: "Your password is saved. Sign in with the email address your invitation was sent to.",
    doneLink: "Sign in to the admin",
    oldTitle: "This invitation no longer works",
    old: "An invitation works once, and for a few days. Ask the person who invited you to send a new one. If you have already chosen a password, sign in.",
  },
};

/**
 * Chooses a password with the token from an email: a new one from a reset
 * link, or the first one from a staff invitation. The backend takes both at
 * the same endpoint. The token is taken out of the address as soon as the
 * page has read it, so it does not stay in the history or a copied link.
 */
export function ResetPassword({
  token,
  purpose = "reset",
  restaurant,
}: {
  token: string | undefined;
  purpose?: keyof typeof words;
  /** For an invitation: whose team this is. */
  restaurant?: string;
}) {
  const say = words[purpose];
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("token")) return;
    url.searchParams.delete("token");
    window.history.replaceState(null, "", url.pathname + url.search);
  }, []);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [fieldError, setFieldError] = useState<string>();
  const [expired, setExpired] = useState(!token);
  const [other, setOther] = useState<string>();

  if (done)
    return (
      <>
        <Eyebrow>{say.eyebrow}</Eyebrow>
        <CardTitle>{say.doneTitle}</CardTitle>
        <p role="status">{say.done}</p>
        <a href="/admin" className={buttonClass("primary")}>
          {say.doneLink}
        </a>
      </>
    );
  if (expired)
    return (
      <>
        <Eyebrow>{say.eyebrow}</Eyebrow>
        <CardTitle>{say.oldTitle}</CardTitle>
        <p role="alert">{say.old}</p>
        <a href="/admin" className={buttonClass("dark")}>
          Go to sign in
        </a>
      </>
    );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !token) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password !== String(form.get("again"))) {
      setFieldError("The two passwords are not the same.");
      return;
    }
    setBusy(true);
    setFieldError(undefined);
    setOther(undefined);
    try {
      await resetPassword({ token, password });
      setDone(true);
    } catch (thrown) {
      if (thrown instanceof ApiProblem && thrown.code === "INVALID_RESET_TOKEN")
        setExpired(true);
      else {
        const text = passwordProblem(thrown);
        if (text) setFieldError(text);
        else {
          const problem = signInProblem(thrown);
          setOther(
            problem.kind === "wait"
              ? waitMessage(problem.until, problem.at)
              : problem.kind === "other"
                ? problem.text
                : "The password could not be saved. Try again.",
          );
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Eyebrow>{say.eyebrow}</Eyebrow>
      <CardTitle>{say.title(restaurant)}</CardTitle>
      {say.intro ? <p className="text-ink2">{say.intro}</p> : null}
      {other ? (
        <Notice>
          <p className="font-semibold">{other}</p>
        </Notice>
      ) : null}
      <form
        // If the page's script has not started yet, the browser sends the
        // form itself. As a POST, the password never lands in the address.
        method="post"
        onSubmit={submit}
        aria-label={say.label}
        noValidate
        className="grid gap-4"
      >
        <Field
          label="New password"
          hint="At least 8 characters."
          error={fieldError}
        >
          {(props) => (
            <Input
              {...props}
              name="password"
              type="password"
              autoComplete="new-password"
              required
            />
          )}
        </Field>
        <Field label="New password again">
          {(props) => (
            <Input
              {...props}
              name="again"
              type="password"
              autoComplete="new-password"
              required
            />
          )}
        </Field>
        <Button type="submit" variant="primary" busy={busy}>
          {busy ? "Saving…" : say.save}
        </Button>
      </form>
    </>
  );
}

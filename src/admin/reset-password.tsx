"use client";

import { type FormEvent, useState } from "react";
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

/** Chooses a new password with the token from the reset email. */
export function ResetPassword({ token }: { token: string | undefined }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [fieldError, setFieldError] = useState<string>();
  const [expired, setExpired] = useState(!token);
  const [other, setOther] = useState<string>();

  if (done)
    return (
      <>
        <Eyebrow>Restaurant admin</Eyebrow>
        <CardTitle>Password changed</CardTitle>
        <p role="status">
          You are signed out everywhere. Sign in with your new password.
        </p>
        <a href="/admin" className={buttonClass("primary")}>
          Sign in
        </a>
      </>
    );
  if (expired)
    return (
      <>
        <Eyebrow>Restaurant admin</Eyebrow>
        <CardTitle>This link no longer works</CardTitle>
        <p role="alert">
          A reset link works once and for a short time. Ask for a new one from
          the sign-in page.
        </p>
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
                : "The password could not be changed. Try again.",
          );
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Eyebrow>Restaurant admin</Eyebrow>
      <CardTitle>Choose a new password</CardTitle>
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
        aria-label="Choose a new password"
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
          {busy ? "Saving…" : "Save the new password"}
        </Button>
      </form>
    </>
  );
}

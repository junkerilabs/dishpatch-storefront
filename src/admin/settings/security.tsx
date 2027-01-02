"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { choosePin } from "@/api/generated/endpoints/staff-pin-controller/staff-pin-controller";
import { changeOwnPassword, signOut } from "@/api/session";
import { Button, buttonClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { adminHref } from "../locations";
import { ChatAgents } from "./chat-agents";
import { CodeApp } from "./code-app";
import { passwordProblem, pinProblem } from "./settings-rules";

/** The signed-in person's own password. */
function Password() {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ current?: string; new?: string }>({});
  const [failure, setFailure] = useState<unknown>();
  const [done, setDone] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = event.currentTarget;
    const form = new FormData(fields);
    const current = String(form.get("current"));
    const next = String(form.get("new"));
    const found = {
      current: current ? undefined : "Enter your current password.",
      new: !next
        ? "Enter a new password."
        : next.length < 8
          ? "Use at least 8 characters."
          : next !== String(form.get("again"))
            ? "Passwords don’t match."
            : undefined,
    };
    setErrors(found);
    setFailure(undefined);
    setDone(false);
    if (found.current || found.new) return;
    setBusy(true);
    try {
      await changeOwnPassword({ currentPassword: current, newPassword: next });
      fields.reset();
      setDone(true);
    } catch (error) {
      const problem = passwordProblem(error);
      if (problem) setErrors({ [problem.field]: problem.text });
      else setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="Password"
        sub="Changing it signs out your other devices."
      />
      <form
        onSubmit={save}
        noValidate
        aria-label="Change password"
        className="grid max-w-md gap-4 px-4 pb-4"
      >
        {failure ? (
          <ProblemNotice title="Password not changed" error={failure} />
        ) : null}
        {done ? (
          <Notice tone="ok">
            <p>Password changed. Your other devices are signed out.</p>
          </Notice>
        ) : null}
        <Field label="Current password" error={errors.current}>
          {(field) => (
            <Input
              {...field}
              name="current"
              type="password"
              autoComplete="current-password"
            />
          )}
        </Field>
        <Field
          label="New password"
          hint="At least 8 characters"
          error={errors.new}
        >
          {(field) => (
            <Input
              {...field}
              name="new"
              type="password"
              autoComplete="new-password"
            />
          )}
        </Field>
        <Field label="Confirm new password">
          {(field) => (
            <Input
              {...field}
              name="again"
              type="password"
              autoComplete="new-password"
            />
          )}
        </Field>
        <div>
          <Button type="submit" variant="dark" busy={busy}>
            {busy ? "Saving…" : "Change password"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/**
 * The PIN the signed-in person enters on the restaurant's tills. What they
 * type lives in the two fields until it is saved, and nowhere else.
 */
function TillPin() {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ pin?: string; again?: string }>({});
  const [failure, setFailure] = useState<unknown>();
  const [done, setDone] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = event.currentTarget;
    const form = new FormData(fields);
    const pin = String(form.get("pin"));
    const found = !/^[0-9]{4,6}$/.test(pin)
      ? { pin: "Use 4 to 6 digits." }
      : pin !== String(form.get("pinAgain"))
        ? { again: "PINs don’t match." }
        : {};
    setErrors(found);
    setFailure(undefined);
    setDone(false);
    if (found.pin || found.again) return;
    setBusy(true);
    try {
      await choosePin({ pin });
      fields.reset();
      setDone(true);
    } catch (error) {
      const refused = pinProblem(error);
      if (refused) setErrors({ pin: refused });
      else setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  const input = {
    type: "password",
    inputMode: "numeric",
    // Keeps the browser from filling in the person's password.
    autoComplete: "new-password",
  } as const;
  return (
    <Card>
      <CardHead title="Till PIN" />
      <form
        onSubmit={save}
        noValidate
        aria-label="Till PIN"
        className="grid max-w-md gap-4 px-4 pb-4"
      >
        {failure ? (
          <ProblemNotice title="PIN not saved" error={failure} />
        ) : null}
        {done ? (
          <Notice tone="ok">
            <p>PIN saved.</p>
          </Notice>
        ) : null}
        <Field label="New PIN" hint="4 to 6 digits" error={errors.pin}>
          {(field) => <Input {...field} {...input} name="pin" />}
        </Field>
        <Field label="Confirm new PIN" error={errors.again}>
          {(field) => <Input {...field} {...input} name="pinAgain" />}
        </Field>
        <div>
          <Button type="submit" variant="dark" busy={busy}>
            {busy ? "Saving…" : "Save PIN"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Ends every session of this person, this one included. */
function Sessions() {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  async function leave() {
    setBusy(true);
    setFailure(undefined);
    try {
      // The gate shows the sign-in page as soon as the session is gone.
      await signOut(true);
    } catch (error) {
      setFailure(error);
      setBusy(false);
    }
  }
  return (
    <Card>
      <CardHead title="Signed-in devices" />
      <div className="px-4 pb-4">
        <Button variant="danger" onClick={() => setAsking(true)}>
          Sign out everywhere
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        title="Sign out everywhere?"
        action="Sign out everywhere"
        busyAction="Signing out…"
        busy={busy}
        error={failure}
        errorTitle="You are still signed in"
        onConfirm={() => void leave()}
        onClose={() => {
          setAsking(false);
          setFailure(undefined);
        }}
      >
        <p>
          You’ll be signed out on all devices, including this one. Kitchen
          screens signed in as you will stop showing orders.
        </p>
      </ConfirmDialog>
    </Card>
  );
}

/** The person's password, till PIN, code app and sessions, the chat agents, and for an owner the way to the activity log. */
export function Security({
  owner,
  manager,
  locationId,
}: {
  owner: boolean;
  /** Managers and owners. The rest of the staff cannot connect a chat agent. */
  manager: boolean;
  /** The location the address keeps, if any. */
  locationId: string | undefined;
}) {
  return (
    <div className="grid max-w-3xl gap-4">
      <Password />
      <TillPin />
      <CodeApp />
      <Sessions />
      {manager ? <ChatAgents owner={owner} /> : null}
      {owner ? (
        <Card>
          <CardHead title="Activity log" />
          <div className="px-4 pb-4">
            <Link
              href={adminHref("/activity", locationId)}
              className={buttonClass("outline")}
            >
              View activity log
            </Link>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

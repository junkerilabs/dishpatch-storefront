"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { etagOf, ifMatch } from "@/api/etag";
import {
  getGetMailAccountQueryKey,
  getMailAccount,
  removeMailAccount,
  saveMailAccount,
  sendMailAccountTest,
  useGetMailAccount,
} from "@/api/generated/endpoints/mail-account-controller/mail-account-controller";
import type { MailAccountResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EditConflict } from "@/components/admin/edit-conflict";
import { Field, Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { platformName } from "@/lib/platform";
import { applyFieldErrors, isEditConflict } from "../problems";
import { useUnsavedChanges } from "../use-unsaved-changes";

/** How the connection is protected, with the port that usually goes with it. */
const securities = [
  { value: "STARTTLS", label: "STARTTLS", port: "587" },
  { value: "IMPLICIT_TLS", label: "TLS (or SSL)", port: "465" },
] as const;

const schema = z.object({
  fromName: z.string().trim().min(1, "Enter the name guests see.").max(100),
  fromAddress: z.email("Enter the address guests see.").max(320),
  host: z
    .string()
    .trim()
    .min(1, "Enter the mail server’s name.")
    .max(253)
    .regex(/^\S*$/, "Enter the name without spaces, like smtp.example.com."),
  tlsMode: z.enum(["STARTTLS", "IMPLICIT_TLS"]),
  port: z
    .string()
    .trim()
    .regex(/^\d{1,5}$/, "Enter a port, such as 587.")
    .refine(
      (port) => Number(port) >= 1 && Number(port) <= 65535,
      "Enter a port, such as 587.",
    ),
  // The backend allows a server without a sign-in. No email provider runs one,
  // and leaving it out by mistake would pass the check and then send nothing.
  username: z.string().trim().min(1, "Enter the account’s user name.").max(320),
  password: z.string().max(1024),
});
type Values = z.infer<typeof schema>;
const fields = [
  "fromName",
  "fromAddress",
  "host",
  "tlsMode",
  "port",
  "username",
  "password",
] as const;

/** The form for an account. The password never comes back, so it starts empty. */
const valuesOf = (account: MailAccountResponse): Values => ({
  fromName: account.fromName ?? "",
  fromAddress: account.fromAddress ?? "",
  host: account.host ?? "",
  tlsMode: account.tlsMode === "IMPLICIT_TLS" ? "IMPLICIT_TLS" : "STARTTLS",
  port: String(account.port ?? 587),
  username: account.username ?? "",
  password: "",
});

/**
 * The email account a restaurant's guests hear from. It is the platform's
 * until an owner enters the restaurant's own. The backend signs in to it
 * before it saves it, so an account that does not work is never used.
 */
export function MailAccount() {
  const account = useGetMailAccount();
  if (account.isPending)
    return (
      <p role="status" className="text-mut">
        Loading the email account…
      </p>
    );
  if (account.isError)
    return (
      <ProblemNotice
        title="The email account could not be loaded"
        error={account.error}
        onRetry={() => void account.refetch()}
      />
    );
  return (
    <MailAccountForm account={account.data.data} etag={etagOf(account.data)} />
  );
}

function MailAccountForm({
  account,
  etag: loadedEtag,
}: {
  account: MailAccountResponse;
  etag: string | undefined;
}) {
  const queries = useQueryClient();
  const own = account.ownAccount === true;
  const [etag, setEtag] = useState(loadedEtag);
  const [conflict, setConflict] = useState(false);
  const [loadingNewer, setLoadingNewer] = useState(false);
  const [failure, setFailure] = useState<{ title: string; error: unknown }>();
  const [done, setDone] = useState<string>();
  const [testing, setTesting] = useState(false);
  const [removing, setRemoving] = useState<{
    busy: boolean;
    error?: unknown;
  }>();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: valuesOf(account),
  });
  const { errors, isDirty, isSubmitting } = form.formState;
  useUnsavedChanges(isDirty);

  // A newer copy fills the form unless someone is typing in it.
  const { reset } = form;
  const dirty = useRef(isDirty);
  dirty.current = isDirty;
  useEffect(() => {
    if (dirty.current) return;
    setEtag(loadedEtag);
    reset(valuesOf(account));
  }, [account, loadedEtag, reset]);

  const touched = () => setDone(undefined);
  const start = () => {
    setFailure(undefined);
    setDone(undefined);
  };

  const save = form.handleSubmit(async (values) => {
    start();
    try {
      const response = await saveMailAccount(
        {
          ...values,
          port: Number(values.port),
          password: values.password || undefined,
        },
        ifMatch(etag),
      );
      setConflict(false);
      setEtag(etagOf(response));
      form.reset(valuesOf(response.data));
      queries.setQueryData(getGetMailAccountQueryKey(), response);
      setDone("The account works. Guests’ emails come from it from now on.");
    } catch (error) {
      if (isEditConflict(error)) return setConflict(true);
      if (
        error instanceof ApiProblem &&
        error.code === "MAIL_PASSWORD_REQUIRED"
      )
        return form.setError(
          "password",
          { message: "Enter the password for this server and user name." },
          { shouldFocus: true },
        );
      const rest = applyFieldErrors(error, form.setError, fields);
      const onTheFields =
        error instanceof ApiProblem && error.errors.length > 0;
      if (rest.length > 0 || !onTheFields)
        setFailure({ title: "Not saved", error });
    }
  });

  async function test() {
    start();
    setTesting(true);
    try {
      await sendMailAccountTest();
      setDone(
        "Sent. Look for it in the inbox of the address you sign in with.",
      );
    } catch (error) {
      setFailure({ title: "The test email was not sent", error });
    } finally {
      setTesting(false);
    }
  }

  async function remove() {
    start();
    setRemoving({ busy: true });
    try {
      await removeMailAccount();
      setConflict(false);
      form.reset(valuesOf({}));
      setRemoving(undefined);
      await queries.invalidateQueries({
        queryKey: getGetMailAccountQueryKey(),
      });
      setDone(`Removed. Guests’ emails come from ${platformName}’s address.`);
    } catch (error) {
      setRemoving({ busy: false, error });
    }
  }

  return (
    <>
      <Card aria-labelledby="mail-account-title" className="max-w-3xl">
        <CardHead
          id="mail-account-title"
          title="Your own email account"
          sub="Optional. It counts for every location of the restaurant."
        />
        <form onSubmit={save} noValidate className="grid gap-4 px-4 pb-4">
          <p>
            {own ? (
              <>
                Guests’ emails come from <b>{account.fromName}</b>,{" "}
                <span className="break-words">{account.fromAddress}</span>.
              </>
            ) : (
              <>
                Guests’ emails come from {platformName}’s address, with your
                restaurant’s name. Enter your own account to send them from your
                address.
              </>
            )}
          </p>
          {conflict ? (
            <EditConflict
              loading={loadingNewer}
              onLoadNewer={async () => {
                setLoadingNewer(true);
                try {
                  // Only the version is taken: the form stays as typed.
                  setEtag(etagOf(await getMailAccount()));
                  setConflict(false);
                } catch (error) {
                  setFailure({ title: "Not loaded", error });
                } finally {
                  setLoadingNewer(false);
                }
              }}
            />
          ) : null}
          {failure ? (
            <ProblemNotice title={failure.title} error={failure.error} />
          ) : null}

          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field label="Sender name" error={errors.fromName?.message}>
              {(field) => (
                <Input
                  {...field}
                  autoComplete="off"
                  maxLength={100}
                  {...form.register("fromName", { onChange: touched })}
                />
              )}
            </Field>
            <Field label="Sender address" error={errors.fromAddress?.message}>
              {(field) => (
                <Input
                  {...field}
                  type="email"
                  autoComplete="off"
                  maxLength={320}
                  {...form.register("fromAddress", { onChange: touched })}
                />
              )}
            </Field>
            <Field
              label="Mail server"
              hint="Your email provider lists it as the SMTP or outgoing server."
              error={errors.host?.message}
              className="sm:col-span-2"
            >
              {(field) => (
                <Input
                  {...field}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={253}
                  placeholder="smtp.example.com"
                  {...form.register("host", { onChange: touched })}
                />
              )}
            </Field>
            <Field label="Security" error={errors.tlsMode?.message}>
              {(field) => (
                <Select
                  {...field}
                  {...form.register("tlsMode", {
                    onChange: (event) => {
                      touched();
                      // The usual port follows; one typed by hand stays.
                      const port = form.getValues("port");
                      const usual = securities.find(
                        (one) => one.value === event.target.value,
                      );
                      if (usual && securities.some((one) => one.port === port))
                        form.setValue("port", usual.port, {
                          shouldDirty: true,
                        });
                    },
                  })}
                >
                  {securities.map((one) => (
                    <option key={one.value} value={one.value}>
                      {one.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Port" error={errors.port?.message}>
              {(field) => (
                <Input
                  {...field}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={5}
                  {...form.register("port", { onChange: touched })}
                />
              )}
            </Field>
            <Field label="User name" error={errors.username?.message}>
              {(field) => (
                <Input
                  {...field}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={320}
                  {...form.register("username", { onChange: touched })}
                />
              )}
            </Field>
            <Field
              label="Password"
              hint={
                account.passwordSet
                  ? "Saved, and never shown. Leave it empty to keep it."
                  : "Gmail and some others want an app password here, not your usual one."
              }
              error={errors.password?.message}
            >
              {(field) => (
                <Input
                  {...field}
                  type="password"
                  autoComplete="new-password"
                  maxLength={1024}
                  {...form.register("password", { onChange: touched })}
                />
              )}
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="dark" busy={isSubmitting}>
              {isSubmitting ? "Checking the account…" : "Check and save"}
            </Button>
            {own ? (
              <>
                <Button
                  busy={testing}
                  disabled={isDirty || isSubmitting}
                  onClick={test}
                >
                  {testing ? "Sending…" : "Email me a test"}
                </Button>
                <Button
                  variant="danger"
                  disabled={isSubmitting}
                  onClick={() => setRemoving({ busy: false })}
                >
                  Remove the account
                </Button>
              </>
            ) : null}
          </div>
          {done ? (
            <Notice tone="ok" quiet>
              <p>{done}</p>
            </Notice>
          ) : null}
        </form>
      </Card>
      <ConfirmDialog
        open={removing !== undefined}
        title="Remove your email account?"
        action="Remove the account"
        busyAction="Removing…"
        busy={removing?.busy ?? false}
        error={removing?.error}
        errorTitle="Not removed"
        onConfirm={() => void remove()}
        onClose={() => setRemoving(undefined)}
      >
        <p>
          Guests’ emails will come from {platformName}’s address again, with
          your restaurant’s name. The saved password is deleted.
        </p>
      </ConfirmDialog>
    </>
  );
}

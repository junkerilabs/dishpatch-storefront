"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  getGetAuthenticatorQueryKey,
  removeAuthenticator,
  replaceRecoveryCodes,
  startAuthenticatorSetup,
  useGetAuthenticator,
} from "@/api/generated/endpoints/authenticator-controller/authenticator-controller";
import type { AuthenticatorSetup } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { turnOnCodeApp } from "@/api/session";
import { Button, buttonClass } from "@/components/admin/button";
import { Card, CardHead, Mono } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { CopyButton } from "@/components/admin/copy-button";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { platformName } from "@/lib/platform";
import { useUnsavedChanges } from "../use-unsaved-changes";
import { codeAppProblem, groupedKey } from "./settings-rules";

// The signed-in person's own code app (DS-111). The key, the QR code and the
// recovery codes live in the state of these components and nowhere else: not
// in the query cache, the browser's storage, an address or a log. The QR code
// is the backend's own picture, so no other service ever sees the key.

const codeOf = (error: unknown) =>
  error instanceof ApiProblem ? error.code : undefined;
const sixDigits = /^\d{6}$/;
const SIX_DIGITS_TEXT = "Enter the 6 digits from your app.";

/** The six digits a code app shows. */
function CodeField({
  error,
  value,
  onChange,
  ...input
}: {
  error?: string;
  value: string;
  onChange: (code: string) => void;
} & Pick<ComponentProps<"input">, "autoFocus">) {
  return (
    <Field label="Code from your app" error={error}>
      {(field) => (
        <Input
          {...field}
          {...input}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          className="max-w-40 text-lg font-semibold tracking-[0.2em] tabular-nums"
          value={value}
          onChange={(event) => onChange(event.target.value.replace(/\D/g, ""))}
        />
      )}
    </Field>
  );
}

function download(codes: readonly string[]) {
  const url = URL.createObjectURL(
    new Blob(
      [
        `${platformName} recovery codes\nEach code signs you in once, in place of the code from your app.\n\n${codes.join("\n")}\n`,
      ],
      { type: "text/plain;charset=utf-8" },
    ),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "recovery-codes.txt";
  link.click();
  URL.revokeObjectURL(url);
}

/** New recovery codes. The backend shows them only once, and so does this. */
function RecoveryCodes({
  codes,
  news,
  onDone,
}: {
  codes: readonly string[];
  /** What just happened, said with the codes. */
  news: string;
  onDone: () => void;
}) {
  // They cannot be read again, so leaving the page asks first.
  useUnsavedChanges(true);
  // What was pressed is gone. The keyboard and a screen reader go on here.
  const top = useRef<HTMLElement>(null);
  useEffect(() => top.current?.focus(), []);
  return (
    <section
      ref={top}
      tabIndex={-1}
      aria-label="Your recovery codes"
      className="grid gap-4 outline-none"
    >
      <Notice tone="ok">
        <p>{news}</p>
      </Notice>
      <p>
        Save these recovery codes now. They are shown only this once. If you
        lose your phone, each one signs you in once.
      </p>
      <ul className="border-line bg-soft grid grid-cols-2 gap-x-4 gap-y-2 rounded-md border px-4 py-3">
        {codes.map((code) => (
          <li key={code}>
            <Mono className="text-[15px]">{code}</Mono>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => download(codes)}>Download</Button>
        <CopyButton as="button" label="Copy" text={codes.join("\n")} />
      </div>
      <div>
        <Button variant="dark" onClick={onDone}>
          I have saved them
        </Button>
      </div>
    </section>
  );
}

const Step = ({ n, children }: { n: number; children: ReactNode }) => (
  <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
    <span
      aria-hidden="true"
      className="bg-ink text-paper flex size-6 items-center justify-center rounded-full text-[13px] font-bold"
    >
      {n}
    </span>
    <div className="grid justify-items-start gap-3">{children}</div>
  </li>
);

/**
 * Sets a code app up: the password, then the app and its first code, then the
 * recovery codes. Nothing changes at sign-in until that first code is right.
 */
export function CodeAppSetup({
  onCodes,
  onDone,
  onCancel,
  onAlreadyOn,
}: {
  /** The app is on and the recovery codes are shown. */
  onCodes?: () => void;
  /** The recovery codes are put away. */
  onDone: () => void;
  onCancel?: () => void;
  /** It was set up somewhere else meanwhile. */
  onAlreadyOn?: () => void;
}) {
  const [setup, setSetup] = useState<AuthenticatorSetup>();
  const [codes, setCodes] = useState<readonly string[]>();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string>();
  const [failure, setFailure] = useState<unknown>();
  const [ranOut, setRanOut] = useState(false);

  /** Runs one step. A refusal of what was typed is shown under the field. */
  async function run(step: () => Promise<void>) {
    setBusy(true);
    setWrong(undefined);
    setFailure(undefined);
    setRanOut(false);
    try {
      await step();
    } catch (error) {
      const text = codeAppProblem(error);
      if (text) setWrong(text);
      else if (setup && codeOf(error) === "SECOND_FACTOR_NOT_SET_UP") {
        setSetup(undefined);
        setRanOut(true);
      } else if (codeOf(error) === "SECOND_FACTOR_ALREADY_SET_UP") {
        setSetup(undefined);
        setFailure(error);
        onAlreadyOn?.();
      } else setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = new FormData(event.currentTarget).get("password");
    const currentPassword = String(typed);
    if (!currentPassword) return setWrong("Enter your current password.");
    void run(async () => {
      const { data } = await startAuthenticatorSetup({ currentPassword });
      setCode("");
      setSetup(data);
    });
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sixDigits.test(code)) return setWrong(SIX_DIGITS_TEXT);
    void run(async () => {
      try {
        const given = await turnOnCodeApp(code);
        setSetup(undefined);
        setCodes(given);
        onCodes?.();
      } finally {
        setCode("");
      }
    });
  }

  if (codes)
    return (
      <RecoveryCodes
        codes={codes}
        news="Your code app is on. Your other devices are signed out."
        onDone={onDone}
      />
    );

  const cancel = onCancel ? (
    <Button onClick={onCancel} disabled={busy}>
      Cancel
    </Button>
  ) : null;
  const problem = failure ? (
    <ProblemNotice title="Your code app was not set up" error={failure} />
  ) : null;

  if (!setup)
    return (
      <form
        method="post"
        onSubmit={start}
        noValidate
        aria-label="Set up your code app"
        className="grid max-w-md gap-4"
      >
        {problem}
        {ranOut ? (
          <Notice tone="warn">
            <p>
              The time to finish ran out, and that key no longer works. Start
              again.
            </p>
          </Notice>
        ) : null}
        <Field label="Your password" error={wrong}>
          {(field) => (
            <Input
              {...field}
              name="password"
              type="password"
              autoComplete="current-password"
              autoFocus
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="dark" busy={busy}>
            {busy ? "Checking…" : "Continue"}
          </Button>
          {cancel}
        </div>
      </form>
    );

  return (
    <form
      onSubmit={confirm}
      noValidate
      aria-label="Set up your code app"
      className="grid gap-4"
    >
      {problem}
      <ol className="grid gap-5">
        <Step n={1}>
          <p>
            Open a code app on your phone, such as Google Authenticator,
            Microsoft Authenticator or 1Password.
          </p>
        </Step>
        <Step n={2}>
          <p>Scan this picture with the app, or type the key into it.</p>
          {/* biome-ignore lint/performance/noImgElement: a picture made for this one answer, already in the page */}
          <img
            src={setup.qrCode}
            alt="QR code for your code app"
            className="border-line size-48 rounded-md border bg-white p-1 [image-rendering:pixelated]"
          />
          <div className="grid justify-items-start">
            <Mono className="text-[15px] [overflow-wrap:anywhere]">
              {groupedKey(setup.secret ?? "")}
            </Mono>
            <CopyButton label="Copy the key" text={setup.secret ?? ""} />
          </div>
          {/* A phone cannot scan its own screen. */}
          <a
            href={setup.otpauthUri}
            className={buttonClass("outline", false, "md:hidden")}
          >
            Open a code app on this phone
          </a>
        </Step>
        <Step n={3}>
          <CodeField autoFocus error={wrong} value={code} onChange={setCode} />
        </Step>
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="dark" busy={busy}>
          {busy ? "Checking…" : "Turn on"}
        </Button>
        {cancel}
      </div>
    </form>
  );
}

const codesLeft = (left: number) =>
  left === 0
    ? "You have no recovery codes left. Make new ones, or a lost phone keeps you out."
    : `You have ${left} recovery code${left === 1 ? "" : "s"} left.`;

/** Whether the person has a code app, and everything they can do with it. */
export function CodeApp() {
  const status = useGetAuthenticator();
  const queries = useQueryClient();
  const refresh = () =>
    queries.invalidateQueries({ queryKey: getGetAuthenticatorQueryKey() });
  const [settingUp, setSettingUp] = useState(false);
  const [codes, setCodes] = useState<readonly string[]>();
  const [asking, setAsking] = useState<"codes" | "off">();
  // The words of the question stay while it closes.
  const [asked, setAsked] = useState<"codes" | "off">("codes");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string>();
  const [failure, setFailure] = useState<unknown>();
  const [turnedOff, setTurnedOff] = useState(false);
  // What was pressed is often gone after a change. The keyboard and a screen
  // reader then go on at the top of this part.
  const body = useRef<HTMLDivElement>(null);
  const changed = useRef(false);

  const { enabled, required, recoveryCodesLeft = 0 } = status.data?.data ?? {};

  function ask(what: "codes" | "off") {
    changed.current = false;
    setAsked(what);
    setAsking(what);
    setCode("");
    setWrong(undefined);
    setFailure(undefined);
  }
  function back() {
    setSettingUp(false);
    setCodes(undefined);
    body.current?.focus();
  }

  async function answer() {
    const typed = code.trim();
    if (asked === "codes" && !sixDigits.test(typed))
      return setWrong(SIX_DIGITS_TEXT);
    if (!typed)
      return setWrong("Enter a code from your app, or a recovery code.");
    setBusy(true);
    setWrong(undefined);
    setFailure(undefined);
    try {
      if (asked === "codes") {
        const { data } = await replaceRecoveryCodes({ code: typed });
        setCodes(data.recoveryCodes ?? []);
      } else {
        await removeAuthenticator({ code: typed });
        setTurnedOff(true);
      }
      changed.current = true;
      // The page is as it will be before the question closes onto it.
      await refresh();
      setAsking(undefined);
    } catch (error) {
      const text = codeAppProblem(error);
      if (text) setWrong(text);
      else setFailure(error);
      setCode("");
      // It was changed somewhere else: show what is true now.
      if (codeOf(error)?.startsWith("SECOND_FACTOR_")) void refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="Sign-in code app"
        sub="Sign-in asks for a code from an app on your phone after your password. Someone who learns your password still cannot get in."
      >
        {status.data ? (
          <Chip tone={enabled ? "ok" : "info"}>{enabled ? "On" : "Off"}</Chip>
        ) : null}
      </CardHead>
      <div
        ref={body}
        tabIndex={-1}
        className="grid gap-3 px-4 pb-4 outline-none"
      >
        {status.isError ? (
          <ProblemNotice
            title="Your code app could not be checked"
            error={status.error}
            onRetry={() => void status.refetch()}
          />
        ) : status.isPending ? (
          <p role="status" className="text-mut">
            Loading…
          </p>
        ) : settingUp ? (
          <CodeAppSetup
            onCodes={() => void refresh()}
            onDone={back}
            onCancel={back}
            onAlreadyOn={() => {
              back();
              void refresh();
            }}
          />
        ) : codes ? (
          <RecoveryCodes
            codes={codes}
            news="You have new recovery codes. The old ones no longer work."
            onDone={back}
          />
        ) : enabled ? (
          <>
            {recoveryCodesLeft < 4 ? (
              <Notice tone="warn" quiet>
                <p>{codesLeft(recoveryCodesLeft)}</p>
              </Notice>
            ) : (
              <p>{codesLeft(recoveryCodesLeft)}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => ask("codes")}>New recovery codes</Button>
              {required ? null : (
                <Button variant="danger" onClick={() => ask("off")}>
                  Turn off
                </Button>
              )}
            </div>
            {required ? (
              <p className="text-ink2 text-sm">
                Your restaurant asks everyone for a code, so this stays on. For
                a new phone, ask an owner to reset your code app.
              </p>
            ) : null}
          </>
        ) : (
          <>
            {turnedOff ? (
              <Notice tone="ok">
                <p>
                  Your code app is off. Sign-in asks only for your password.
                </p>
              </Notice>
            ) : null}
            <div>
              <Button
                variant="dark"
                onClick={() => {
                  setTurnedOff(false);
                  setSettingUp(true);
                }}
              >
                Set up
              </Button>
            </div>
          </>
        )}
      </div>
      <ConfirmDialog
        open={asking !== undefined}
        title={
          asked === "codes"
            ? "Make new recovery codes?"
            : "Turn off your code app?"
        }
        action={asked === "codes" ? "Make new codes" : "Turn off"}
        busyAction={asked === "codes" ? "Checking…" : "Turning off…"}
        variant={asked === "codes" ? "dark" : "danger"}
        busy={busy}
        error={failure}
        errorTitle="Nothing was changed"
        finalFocus={() => (changed.current ? body.current : true)}
        onConfirm={() => void answer()}
        onClose={() => setAsking(undefined)}
        fields={
          asked === "codes" ? (
            <CodeField
              autoFocus
              error={wrong}
              value={code}
              onChange={setCode}
            />
          ) : (
            <Field label="Code from your app, or a recovery code" error={wrong}>
              {(field) => (
                <Input
                  {...field}
                  name="code"
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={20}
                  autoFocus
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                />
              )}
            </Field>
          )
        }
      >
        <p>
          {asked === "codes"
            ? "The recovery codes you have now stop working."
            : "Sign-in then asks only for your password, and your recovery codes stop working."}
        </p>
      </ConfirmDialog>
    </Card>
  );
}

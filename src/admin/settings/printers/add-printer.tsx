"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  addPrinter,
  claimPrinter,
  printClaimCode,
} from "@/api/generated/endpoints/printer-controller/printer-controller";
import type { PrinterResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { Button } from "@/components/admin/button";
import { Card, CardHead, Mono } from "@/components/admin/card";
import { CopyButton } from "@/components/admin/copy-button";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { Pick } from "@/components/admin/pick";
import { platformName } from "@/lib/platform";
import { applyFieldErrors } from "../../problems";
import {
  type AddStep,
  addSteps,
  claimCode,
  type NewPrinter,
  newPrinterSchema,
  printerProblem,
  roleWords,
} from "./printer-rules";
import { TestPrint } from "./test-print";

/** A refusal in this screen's words, with the request ID for support. */
export function PrinterRefusal({
  title,
  error,
}: {
  title: string;
  error: unknown;
}) {
  return (
    <Notice
      title={title}
      requestId={error instanceof ApiProblem ? error.requestId : undefined}
    >
      <p>{printerProblem(error)}</p>
    </Notice>
  );
}

/**
 * Adds a printer one step at a time: plug it in, name it, have support
 * connect it, type the code it prints, and print a test page. A printer
 * that was added earlier but never finished starts at "Connect it".
 */
export function AddPrinter({
  locationId,
  resume,
  onChanged,
  onClose,
}: {
  locationId: string;
  /** A printer already added, whose code has not been typed in yet. */
  resume?: PrinterResponse;
  /** The list of printers is out of date. */
  onChanged: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<AddStep>(resume ? "connect" : "plug");
  const [printer, setPrinter] = useState<PrinterResponse | undefined>(resume);
  const at = addSteps.findIndex((one) => one.id === step);

  return (
    <Card aria-labelledby="add-printer-title">
      <CardHead
        id="add-printer-title"
        title={
          resume
            ? `Finish setting up ${resume.name ?? "the printer"}`
            : "Add a printer"
        }
        sub={`Step ${at + 1} of ${addSteps.length}: ${addSteps[at].label}`}
      >
        <Button small onClick={onClose}>
          {step === "test" ? "Done" : "Close"}
        </Button>
      </CardHead>
      <ol
        aria-label="Steps"
        className="text-mut m-0 flex list-none flex-wrap gap-x-4 gap-y-1 px-4 pb-3 text-[13px] font-semibold"
      >
        {addSteps.map((one, index) => (
          <li
            key={one.id}
            aria-current={index === at ? "step" : undefined}
            className={
              index === at
                ? "text-ink underline underline-offset-4"
                : index < at
                  ? "text-oktx"
                  : undefined
            }
          >
            {index + 1}. {one.label}
            {index < at ? <span className="sr-only"> (done)</span> : null}
          </li>
        ))}
      </ol>
      <div className="border-line grid gap-4 border-t px-4 py-4">
        {step === "plug" ? <PlugIn onNext={() => setStep("name")} /> : null}
        {step === "name" ? (
          <NameIt
            locationId={locationId}
            onBack={() => setStep("plug")}
            onAdded={(added) => {
              setPrinter(added);
              onChanged();
              setStep("connect");
            }}
          />
        ) : null}
        {step === "connect" && printer ? (
          <ConnectIt
            locationId={locationId}
            printer={printer}
            onNext={() => setStep("code")}
            onClaimed={() => setStep("test")}
          />
        ) : null}
        {step === "code" && printer ? (
          <TypeTheCode
            locationId={locationId}
            printer={printer}
            onBack={() => setStep("connect")}
            onClaimed={(claimed) => {
              setPrinter(claimed);
              onChanged();
              setStep("test");
            }}
          />
        ) : null}
        {step === "test" && printer ? (
          <>
            <p>
              <b>{printer.name ?? "The printer"}</b> is set up. Print a test
              page to see that paper comes out.
            </p>
            <TestPrint locationId={locationId} printer={printer} guided />
            <div>
              <Button variant="dark" onClick={onClose}>
                Done
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </Card>
  );
}

function PlugIn({ onNext }: { onNext: () => void }) {
  return (
    <>
      <ol className="m-0 grid list-decimal gap-1.5 pl-5">
        <li>Put a roll of paper in the printer and close the cover.</li>
        <li>
          Plug in the power and the network cable, and switch the printer on.
        </li>
        <li>
          Print its self-test page. On most printers: switch it off, hold the
          feed button, and switch it on. The printer’s manual has the exact
          steps.
        </li>
        <li>
          Find the <b>CPU ID</b> on that page. The next step asks for it.
        </li>
      </ol>
      <div>
        <Button variant="dark" onClick={onNext}>
          Next: name it
        </Button>
      </div>
    </>
  );
}

function NameIt({
  locationId,
  onBack,
  onAdded,
}: {
  locationId: string;
  onBack: () => void;
  onAdded: (printer: PrinterResponse) => void;
}) {
  const [failure, setFailure] = useState<unknown>();
  const form = useForm<NewPrinter>({
    resolver: zodResolver(newPrinterSchema),
    defaultValues: { cpuId: "", name: "", role: "KITCHEN" },
  });
  const add = form.handleSubmit(async (values) => {
    setFailure(undefined);
    try {
      onAdded((await addPrinter(locationId, values)).data);
    } catch (error) {
      const rest = applyFieldErrors(error, form.setError, ["cpuId", "name"]);
      if (rest.length > 0 || Object.keys(form.formState.errors).length === 0)
        setFailure(error);
    }
  });
  const errors = form.formState.errors;
  return (
    <form onSubmit={add} noValidate className="grid max-w-xl gap-4">
      {failure ? (
        <PrinterRefusal title="The printer was not added" error={failure} />
      ) : null}
      <Field
        label="CPU ID"
        hint="From the printer’s self-test page, such as 60A44C3B0F12."
        error={errors.cpuId?.message}
      >
        {(field) => (
          <Input
            {...field}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={64}
            className="font-mono"
            {...form.register("cpuId")}
          />
        )}
      </Field>
      <Field
        label="Name"
        hint="What your staff call it, such as Kitchen or Counter."
        error={errors.name?.message}
      >
        {(field) => (
          <Input
            {...field}
            autoComplete="off"
            maxLength={100}
            {...form.register("name")}
          />
        )}
      </Field>
      <Pick
        label="What it prints"
        options={Object.entries(roleWords).map(([value, label]) => ({
          value: value as NewPrinter["role"],
          label,
        }))}
        value={form.watch("role")}
        onChange={(role) => form.setValue("role", role, { shouldDirty: true })}
      />
      <div className="flex flex-wrap gap-2">
        <Button onClick={onBack}>Back</Button>
        <Button type="submit" variant="dark" busy={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Adding…" : "Add the printer"}
        </Button>
      </div>
    </form>
  );
}

/** Asks the printer for a new code, and says what happened. */
function useNewCode(locationId: string, printerId: string | undefined) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [claimed, setClaimed] = useState(false);
  async function print() {
    if (!printerId) return;
    setBusy(true);
    setSent(false);
    setFailure(undefined);
    try {
      await printClaimCode(locationId, printerId);
      setSent(true);
    } catch (error) {
      if (
        error instanceof ApiProblem &&
        error.code === "PRINTER_ALREADY_CLAIMED"
      )
        setClaimed(true);
      else setFailure(error);
    } finally {
      setBusy(false);
    }
  }
  return { busy, sent, failure, claimed, print, clear: () => setSent(false) };
}

function ConnectIt({
  locationId,
  printer,
  onNext,
  onClaimed,
}: {
  locationId: string;
  printer: PrinterResponse;
  onNext: () => void;
  onClaimed: () => void;
}) {
  const code = useNewCode(locationId, printer.id);
  return (
    <>
      <Notice tone="info" quiet title={`Contact ${platformName} support`}>
        <p>
          A new printer gets its first login from {platformName} support, not
          from this screen. Send them this printer’s CPU ID and ask for its
          printer login.
        </p>
        <p className="mt-2 flex flex-wrap items-center gap-x-3">
          <span>
            CPU ID: <Mono>{printer.cpuId}</Mono>
          </span>
          {printer.cpuId ? (
            <CopyButton text={printer.cpuId} label="Copy the CPU ID" />
          ) : null}
        </p>
      </Notice>
      <ol className="m-0 grid list-decimal gap-1.5 pl-5">
        <li>
          Support sends back a server address, a port, a user name and a
          password.
        </li>
        <li>
          Type those four into the printer with its setup tool, and restart the
          printer.
        </li>
        <li>
          When the printer connects, it prints a slip with an{" "}
          <b>8-digit code</b>. That can take a minute.
        </li>
      </ol>
      <p className="text-mut text-sm">
        Does your restaurant run its own printer broker? Then make the printer’s
        account there instead of asking support.
      </p>
      {code.sent ? (
        <Notice tone="ok">
          <p>
            A new code was sent to the printer. If no slip comes out, the
            printer is not connected yet.
          </p>
        </Notice>
      ) : null}
      {code.failure ? (
        <PrinterRefusal title="No new code was sent" error={code.failure} />
      ) : null}
      {code.claimed ? (
        <Notice tone="ok">
          <p>This printer is already set up. Go on to the test print.</p>
        </Notice>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {code.claimed ? (
          <Button variant="dark" onClick={onClaimed}>
            Next: test print
          </Button>
        ) : (
          <Button variant="dark" onClick={onNext}>
            It printed a code
          </Button>
        )}
        <Button busy={code.busy} onClick={() => void code.print()}>
          {code.busy ? "Sending…" : "Print the code again"}
        </Button>
      </div>
    </>
  );
}

function TypeTheCode({
  locationId,
  printer,
  onBack,
  onClaimed,
}: {
  locationId: string;
  printer: PrinterResponse;
  onBack: () => void;
  onClaimed: (printer: PrinterResponse) => void;
}) {
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const code = useNewCode(locationId, printer.id);

  async function claim() {
    const digits = claimCode(typed);
    setFailure(undefined);
    code.clear();
    if (!digits)
      return setWrong("Type the 8 digits from the slip the printer printed.");
    setWrong(undefined);
    setBusy(true);
    try {
      onClaimed(
        (await claimPrinter(locationId, printer.id ?? "", { code: digits }))
          .data,
      );
    } catch (error) {
      if (
        error instanceof ApiProblem &&
        error.code === "PRINTER_ALREADY_CLAIMED"
      )
        onClaimed({ ...printer, claimed: true });
      else setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      className="grid max-w-xl gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void claim();
      }}
    >
      {failure ? (
        <PrinterRefusal title="The code was not accepted" error={failure} />
      ) : null}
      {code.failure ? (
        <PrinterRefusal title="No new code was sent" error={code.failure} />
      ) : null}
      {code.sent ? (
        <Notice tone="ok">
          <p>
            A new code is printing. The code on the earlier slip no longer
            works.
          </p>
        </Notice>
      ) : null}
      <Field
        label="Code from the printer"
        hint="The 8 digits on the slip. The code proves the printer is in your restaurant, and it runs out after a while."
        error={wrong}
      >
        {(field) => (
          <Input
            {...field}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={12}
            className="max-w-48 font-mono text-lg tracking-widest"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onBack}>Back</Button>
        <Button type="submit" variant="dark" busy={busy}>
          {busy ? "Checking…" : "Use this code"}
        </Button>
        <Button busy={code.busy} onClick={() => void code.print()}>
          {code.busy ? "Sending…" : "Print a new code"}
        </Button>
      </div>
    </form>
  );
}

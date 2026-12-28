"use client";

import { useState } from "react";
import { printTestPage } from "@/api/generated/endpoints/print-job-controller/print-job-controller";
import { getPrinter } from "@/api/generated/endpoints/printer-controller/printer-controller";
import type { PrinterResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { Button } from "@/components/admin/button";
import { Notice } from "@/components/admin/notice";
import { printerProblem, printerState, type Trouble } from "./printer-rules";

/**
 * Sends a test page to one printer. The backend answers before the page
 * prints, so this reads the printer again and says what stands in the way
 * when it cannot print.
 */
export function TestPrint({
  locationId,
  printer,
  guided = false,
}: {
  locationId: string;
  printer: PrinterResponse;
  /** In the add steps: a larger button, and the result below it. */
  guided?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    { sent: true; troubles: Trouble[] } | { sent: false; error: unknown }
  >();

  async function print() {
    setBusy(true);
    setResult(undefined);
    try {
      await printTestPage(locationId, printer.id ?? "");
      // What the printer last reported: no paper, cover open, or silent.
      const now = await getPrinter(locationId, printer.id ?? "")
        .then((response) => response.data)
        .catch(() => printer);
      setResult({
        sent: true,
        troubles: printerState(now, Date.now()).troubles,
      });
    } catch (error) {
      setResult({ sent: false, error });
    } finally {
      setBusy(false);
    }
  }

  const name = printer.name ?? "the printer";
  return (
    <div className={guided ? "grid gap-3" : "contents"}>
      <Button
        variant={guided ? "dark" : "outline"}
        small={!guided}
        busy={busy}
        aria-label={guided ? undefined : `Test print on ${name}`}
        onClick={() => void print()}
        className={guided ? "justify-self-start" : undefined}
      >
        {busy ? "Sending…" : guided ? "Print a test page" : "Test print"}
      </Button>
      {result?.sent && result.troubles.length === 0 ? (
        <Notice tone="ok" className={guided ? undefined : "basis-full"}>
          <p>
            A test page was sent to {name}. It should come out within a few
            seconds.
          </p>
        </Notice>
      ) : null}
      {result?.sent && result.troubles.length > 0 ? (
        <Notice
          tone="warn"
          title={`The test page was sent, but ${name} may not print it`}
          className={guided ? undefined : "basis-full"}
        >
          <ul className="m-0 list-none p-0">
            {result.troubles.map((trouble) => (
              <li key={trouble.id}>
                <b>{trouble.label}.</b> {trouble.advice}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {result && !result.sent ? (
        <Notice
          title="The test page was not sent"
          requestId={
            result.error instanceof ApiProblem
              ? result.error.requestId
              : undefined
          }
          className={guided ? undefined : "basis-full"}
        >
          <p>{printerProblem(result.error)}</p>
        </Notice>
      ) : null}
    </div>
  );
}

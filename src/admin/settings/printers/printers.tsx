"use client";

import { useQueryClient } from "@tanstack/react-query";
import { PrinterIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useGetAdminLocation } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import {
  getListPrintersQueryKey,
  issueBrokerLogin,
  removePrinter,
  useListPrinters,
} from "@/api/generated/endpoints/printer-controller/printer-controller";
import type {
  PrinterBrokerLogin,
  PrinterResponse,
} from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead, Mono } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { CopyButton } from "@/components/admin/copy-button";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { AddPrinter, PrinterRefusal } from "./add-printer";
import { PrintSettings } from "./print-settings";
import { printerState, roleWords } from "./printer-rules";
import { TestPrint } from "./test-print";

/** How often the printers are asked whether they can print. */
const everyMs = 15_000;

/**
 * A location's kitchen and receipt printers: whether each can print and
 * what to do when it cannot, adding one step by step, a test page, and the
 * print settings.
 */
export function Printers({
  locationId,
  locationName,
}: {
  locationId: string;
  locationName: string;
}) {
  const queries = useQueryClient();
  const list = useListPrinters(
    locationId,
    { size: 50 },
    { query: { refetchInterval: everyMs } },
  );
  const place = useGetAdminLocation(locationId);
  const [adding, setAdding] = useState<
    { resume?: PrinterResponse } | undefined
  >();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, []);

  const refresh = () =>
    queries.invalidateQueries({
      queryKey: getListPrintersQueryKey(locationId),
    });
  const printers = list.data?.data.content ?? [];

  return (
    <div className="grid max-w-3xl gap-4">
      <Card>
        <CardHead
          title="Kitchen printers"
          sub={`The printers at ${locationName}, and whether each can print right now.`}
        >
          {adding ? null : (
            <Button small onClick={() => setAdding({})}>
              Add a printer
            </Button>
          )}
        </CardHead>
        {list.isPending ? (
          <p role="status" className="text-mut px-4 pb-4">
            Loading the printers…
          </p>
        ) : list.isError ? (
          <div className="px-4 pb-4">
            <ProblemNotice
              title="The printers could not be loaded"
              error={list.error}
              onRetry={() => void list.refetch()}
            />
          </div>
        ) : printers.length === 0 ? (
          <p className="text-mut px-4 pb-4">
            No printer has been added at {locationName} yet. Orders still show
            on the Orders screen; nothing prints.
          </p>
        ) : (
          <ul aria-label="Printers" className="m-0 list-none p-0">
            {printers.map((printer) => (
              <PrinterRow
                key={printer.id}
                locationId={locationId}
                printer={printer}
                now={now}
                timeZone={place.data?.data.timeZone}
                onFinish={() => setAdding({ resume: printer })}
                onChanged={refresh}
              />
            ))}
          </ul>
        )}
      </Card>

      {adding ? (
        <AddPrinter
          key={adding.resume?.id ?? "new"}
          locationId={locationId}
          resume={adding.resume}
          onChanged={refresh}
          onClose={() => {
            setAdding(undefined);
            void refresh();
          }}
        />
      ) : null}

      <PrintSettings
        key={locationId}
        locationId={locationId}
        autoAccept={place.data?.data.autoAcceptOrders}
      />
    </div>
  );
}

function PrinterRow({
  locationId,
  printer,
  now,
  timeZone,
  onFinish,
  onChanged,
}: {
  locationId: string;
  printer: PrinterResponse;
  now: number;
  timeZone: string | undefined;
  onFinish: () => void;
  onChanged: () => void;
}) {
  const state = printerState(printer, now, timeZone);
  const name = printer.name ?? "Printer";
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [login, setLogin] = useState<PrinterBrokerLogin>();
  const [asking, setAsking] = useState(false);
  const [loginFailure, setLoginFailure] = useState<unknown>();

  async function remove() {
    setBusy(true);
    setFailure(undefined);
    try {
      await removePrinter(locationId, printer.id ?? "");
      setRemoving(false);
      onChanged();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }
  async function newLogin() {
    setBusy(true);
    setLoginFailure(undefined);
    try {
      setLogin((await issueBrokerLogin(locationId, printer.id ?? "")).data);
      setAsking(false);
    } catch (error) {
      setLoginFailure(error);
      setAsking(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="border-line grid gap-2.5 border-t px-4 py-3">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="bg-soft text-ink2 flex size-11 flex-none items-center justify-center rounded-md"
        >
          <PrinterIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <b className="block [overflow-wrap:anywhere]">{name}</b>
          <span className="text-mut block text-sm">
            {roleWords[printer.role ?? ""] ?? "Other"}
            {printer.cpuId ? (
              <>
                {" · CPU ID "}
                <Mono>{printer.cpuId}</Mono>
              </>
            ) : null}
          </span>
          <span
            className={
              state.tone === "ok" ? "text-mut text-sm" : "text-ink text-sm"
            }
          >
            {state.line}
          </span>
        </div>
        <Chip tone={state.tone}>{state.label}</Chip>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {state.setUp ? (
          <>
            <Button
              small
              aria-label={`New login for ${name}`}
              onClick={() => setAsking(true)}
            >
              New login
            </Button>
            <Button
              small
              variant="danger"
              aria-label={`Remove ${name}`}
              onClick={() => setRemoving(true)}
            >
              Remove
            </Button>
            <TestPrint locationId={locationId} printer={printer} />
          </>
        ) : (
          <>
            <Button
              small
              variant="danger"
              aria-label={`Remove ${name}`}
              onClick={() => setRemoving(true)}
            >
              Remove
            </Button>
            <Button
              small
              variant="dark"
              aria-label={`Finish setting up ${name}`}
              onClick={onFinish}
            >
              Finish setting up
            </Button>
          </>
        )}
      </div>
      {loginFailure ? (
        <PrinterRefusal title="No new login was made" error={loginFailure} />
      ) : null}
      {login ? (
        <Notice tone="info" title={`The new login for ${name}`}>
          <p>
            This is shown once. Type it into the printer with its setup tool
            now. The login the printer had no longer works.
          </p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1">
            <dt>Server</dt>
            <dd>
              <Mono>{login.host}</Mono>
            </dd>
            <dt>Port</dt>
            <dd>
              <Mono>{login.port}</Mono>
              {login.tls ? " (TLS on)" : " (TLS off)"}
            </dd>
            <dt>User name</dt>
            <dd>
              <Mono>{login.username}</Mono>
            </dd>
            <dt>Password</dt>
            <dd className="flex flex-wrap items-center gap-x-3">
              <Mono className="[overflow-wrap:anywhere]">{login.password}</Mono>
              <CopyButton
                text={login.password ?? ""}
                label="Copy the password"
              />
            </dd>
          </dl>
          <Button small className="mt-2" onClick={() => setLogin(undefined)}>
            I have typed it in
          </Button>
        </Notice>
      ) : null}
      <ConfirmDialog
        open={asking}
        title={`Give ${name} a new login?`}
        action="Make a new login"
        busyAction="Making…"
        variant="dark"
        busy={busy}
        onConfirm={() => void newLogin()}
        onClose={() => setAsking(false)}
      >
        <p>
          The printer is disconnected at once and prints nothing until the new
          password has been typed into it with its setup tool.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={removing}
        title={`Remove ${name}?`}
        action="Remove printer"
        busyAction="Removing…"
        busy={busy}
        error={failure}
        errorTitle="Not removed"
        onConfirm={() => void remove()}
        onClose={() => {
          setRemoving(false);
          setFailure(undefined);
        }}
      >
        <p>
          It stops printing for this location at once. To use it again, add it
          again from the start.
        </p>
      </ConfirmDialog>
    </li>
  );
}

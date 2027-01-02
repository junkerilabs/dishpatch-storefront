"use client";

import { type ComponentProps, useState } from "react";
import { makeDevicePairingCode } from "@/api/generated/endpoints/device-controller/device-controller";
import type {
  DeviceResponse,
  EmailOrderSourcesResponse,
  PairingCodeResponse,
} from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input } from "@/components/admin/field";
import { Pick } from "@/components/admin/pick";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDate } from "@/lib/format";
import { deviceKinds } from "./kitchen-rules";

export type Kind = NonNullable<DeviceResponse["kind"]>;

/**
 * What a location may add: a till or a kitchen screen, and the reader of order
 * emails (KAN-444) where emails bring orders in. The link to another till
 * (KAN-433) has a page of its own, Integrations.
 */
export const kindsToAdd = (sources?: EmailOrderSourcesResponse): Kind[] => [
  "TILL",
  "KITCHEN",
  ...(emailsBringOrders(sources) ? (["ORDER_READER"] as const) : []),
];

/** Whether any place's order emails are read at the location. */
export const emailsBringOrders = (sources?: EmailOrderSourcesResponse) =>
  Object.values(sources ?? {}).some(
    (source) => source?.mode !== undefined && source.mode !== "OFF",
  );
const nameMax = 60;

/**
 * Makes a code that pairs a device of one of these kinds, and shows it once
 * (KAN-386). The code lives in this component's state and nowhere else.
 */
export function PairDevice({
  locationId,
  timeZone,
  kinds,
  finalFocus,
  onClose,
}: {
  locationId: string;
  timeZone: string | undefined;
  kinds: Kind[];
  finalFocus: ComponentProps<typeof DialogContent>["finalFocus"];
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>(kinds[0] ?? "TILL");
  const [nameError, setNameError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [made, setMade] = useState<PairingCodeResponse>();

  async function make() {
    const device = { name: name.trim(), kind };
    setNameError(device.name ? undefined : "Enter a name.");
    if (!device.name) return;
    setBusy(true);
    setFailure(undefined);
    try {
      setMade((await makeDevicePairingCode(locationId, device)).data);
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  if (made)
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          showCloseButton={false}
          finalFocus={finalFocus}
          className="gap-4 rounded-lg p-5 text-[15px] sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle className="font-heading text-xl leading-[1.08] font-extrabold tracking-[-0.025em]">
              Enter this code on {name.trim()}
            </DialogTitle>
            <DialogDescription className="text-ink2 text-sm">
              Expires at{" "}
              {formatDate(made.expiresAt, timeZone, {
                hour: "numeric",
                minute: "2-digit",
              })}
              . It won’t be shown again.
            </DialogDescription>
          </DialogHeader>
          <dl className="m-0 grid gap-3">
            <div>
              <dt className="text-mut text-[13px] font-bold">Device code</dt>
              <dd className="m-0 font-mono text-4xl font-bold tracking-wide">
                {made.code}
              </dd>
            </div>
            <div>
              <dt className="text-mut text-[13px] font-bold">
                Web address, if asked
              </dt>
              <dd className="m-0 font-mono text-lg font-bold break-all">
                {window.location.host}
              </dd>
            </div>
          </dl>
          <div className="flex justify-end">
            <Button variant="dark" onClick={onClose}>
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );

  return (
    <ConfirmDialog
      open
      title="Create device code"
      action="Create"
      busyAction="Creating…"
      variant="dark"
      busy={busy}
      error={failure}
      errorTitle="Device code not created"
      finalFocus={finalFocus}
      onClose={onClose}
      onConfirm={() => void make()}
      fields={
        <>
          {kinds.length > 1 ? (
            <Pick
              label="Device type"
              value={kind}
              onChange={setKind}
              options={kinds.map((value) => ({
                value,
                label: deviceKinds[value],
              }))}
            />
          ) : null}
          <Field label="Device name" error={nameError}>
            {(props) => (
              <Input
                {...props}
                value={name}
                maxLength={nameMax}
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
        </>
      }
    />
  );
}

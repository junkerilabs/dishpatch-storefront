"use client";

import { type ComponentProps, useState } from "react";
import { makeDevicePairingCode } from "@/api/generated/endpoints/device-controller/device-controller";
import type {
  DeviceResponse,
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
import { platformName } from "@/lib/platform";
import { deviceKinds } from "./kitchen-rules";

type Kind = NonNullable<DeviceResponse["kind"]>;
const kinds: Kind[] = ["KITCHEN", "TILL", "TILL_LINK", "ORDER_READER"];
const nameMax = 60;

/**
 * Makes a code that pairs a till, a kitchen screen, the link to another till
 * (KAN-433) or the reader of order emails (KAN-444), and shows it once
 * (KAN-386). The code lives in this component's state and nowhere else.
 */
export function PairDevice({
  locationId,
  timeZone,
  finalFocus,
  onClose,
}: {
  locationId: string;
  timeZone: string | undefined;
  finalFocus: ComponentProps<typeof DialogContent>["finalFocus"];
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>("KITCHEN");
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
          <Pick
            label="Device type"
            value={kind}
            onChange={setKind}
            options={kinds.map((value) => ({
              value,
              label: deviceKinds[value],
            }))}
          />
        </>
      }
    >
      {kind === "TILL_LINK" ? (
        <p>
          Sends orders from your other POS to {platformName}. Doesn’t count
          toward your device limit.
        </p>
      ) : null}
      {kind === "ORDER_READER" ? (
        <p>
          Turns order emails into orders. Choose which ones in Emails. Doesn’t
          count toward your device limit.
        </p>
      ) : null}
    </ConfirmDialog>
  );
}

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
    setNameError(device.name ? undefined : "Give the device a name.");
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
              Type this on {name.trim()}
            </DialogTitle>
            <DialogDescription className="text-ink2 text-sm">
              It works once, until{" "}
              {formatDate(made.expiresAt, timeZone, {
                hour: "numeric",
                minute: "2-digit",
              })}
              . It is not shown again.
            </DialogDescription>
          </DialogHeader>
          <dl className="m-0 grid gap-3">
            <div>
              <dt className="text-mut text-[13px] font-bold">Code</dt>
              <dd className="m-0 font-mono text-4xl font-bold tracking-wide">
                {made.code}
              </dd>
            </div>
            <div>
              <dt className="text-mut text-[13px] font-bold">
                Web address, only if the device asks for it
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
      title="Pair a device"
      action="Generate code"
      busyAction="Generating the code…"
      variant="dark"
      busy={busy}
      error={failure}
      errorTitle="No code generated"
      finalFocus={finalFocus}
      onClose={onClose}
      onConfirm={() => void make()}
      fields={
        <>
          <Field label="Name" error={nameError}>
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
            label="Kind"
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
      <p>You get a code to type on the device. Nobody signs in there.</p>
      {kind === "TILL_LINK" ? (
        <p>
          The link is a small program on the other till’s computer that passes
          its orders on to here. A location has one, and it does not count
          toward its devices.
        </p>
      ) : null}
      {kind === "ORDER_READER" ? (
        <p>
          The reader turns the order emails of your website, DoorDash and
          Grubhub into orders here. Choose which ones under Order emails. A
          location has one, and it does not count toward its devices.
        </p>
      ) : null}
    </ConfirmDialog>
  );
}

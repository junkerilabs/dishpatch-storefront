"use client";

import { useRef, useState } from "react";
import {
  unlockDevicePins,
  unpairDevice,
  useGetDeviceLimit,
  useListDevices,
} from "@/api/generated/endpoints/device-controller/device-controller";
import type { DeviceResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { Button } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DataTable } from "@/components/admin/data-table";
import { Notice } from "@/components/admin/notice";
import { enumLabel } from "@/lib/format";
import { platformName } from "@/lib/platform";
import { useNow } from "../../orders/use-open-orders";
import { problemText } from "../../problems";
import { CallerId } from "./caller-id";
import { deviceDay, deviceKinds, lastSeen } from "./kitchen-rules";
import { PairDevice } from "./pair-device";

/** How often the list asks again when each device was last seen. */
const everyMs = 30_000;

/**
 * The tills and kitchen screens paired to a location, from the board "Admin:
 * devices", and the ways to pair and unpair one.
 */
export function Devices({
  locationId,
  locationName,
  timeZone,
}: {
  locationId: string;
  locationName: string;
  timeZone: string | undefined;
}) {
  const list = useListDevices(
    locationId,
    { size: 50 },
    { query: { refetchInterval: everyMs } },
  );
  const allowance = useGetDeviceLimit(locationId, {
    query: { refetchInterval: everyMs },
  });
  const { limit, paired } = allowance.data?.data ?? {};
  const now = useNow(everyMs);
  const [pairing, setPairing] = useState(false);
  const pairButton = useRef<HTMLButtonElement>(null);
  const [unpairing, setUnpairing] = useState<DeviceResponse>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  /** Takes the keyboard once a device, and its button, is gone. */
  const heading = useRef<HTMLHeadingElement>(null);
  const gone = useRef(false);
  /** The device being unlocked, and how the last try ended. */
  const [unlocking, setUnlocking] = useState<string>();
  const [unlocked, setUnlocked] = useState<{ words: string; bad?: boolean }>();
  const name = (device: DeviceResponse | undefined) =>
    device?.name ?? "This device";

  function close() {
    setUnpairing(undefined);
    setFailure(undefined);
  }
  async function unpair() {
    setBusy(true);
    setFailure(undefined);
    try {
      await unpairDevice(locationId, unpairing?.id ?? "");
      gone.current = true;
    } catch (error) {
      // Someone else unpaired it a moment ago: it is as this person wants it.
      gone.current = error instanceof ApiProblem && error.status === 404;
      if (!gone.current) setFailure(error);
    } finally {
      if (gone.current) close();
      await Promise.all([list.refetch(), allowance.refetch()]);
      setBusy(false);
    }
  }

  async function unlock(device: DeviceResponse) {
    setUnlocking(device.id);
    setUnlocked(undefined);
    try {
      await unlockDevicePins(locationId, device.id ?? "");
      setUnlocked({ words: `People can enter PINs on ${name(device)} again.` });
      // Its button goes with the lock.
      heading.current?.focus();
    } catch (error) {
      setUnlocked({ words: problemText(error), bad: true });
    } finally {
      await list.refetch();
      setUnlocking(undefined);
    }
  }

  return (
    <div className="grid max-w-[1040px] gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            ref={heading}
            tabIndex={-1}
            className="font-heading text-xl leading-[1.08] font-extrabold tracking-[-0.025em] outline-none"
          >
            Devices
          </h2>
          <p className="text-mut mt-1">
            Tills and kitchen screens paired to {locationName}
          </p>
          {limit === undefined || paired === undefined ? null : (
            <p className="mt-1 text-sm">
              <b>
                {paired} of {limit} devices
              </b>
              {paired < limit
                ? null
                : ` · To add another, unpair one or ask ${platformName} for more.`}
            </p>
          )}
        </div>
        <Button
          ref={pairButton}
          variant="dark"
          onClick={() => setPairing(true)}
        >
          Pair a device
        </Button>
      </div>
      {unlocked ? (
        <Notice
          tone={unlocked.bad ? "bad" : "ok"}
          title={unlocked.bad ? "Not unlocked" : undefined}
        >
          <p>{unlocked.words}</p>
        </Notice>
      ) : null}
      <Card aria-label="Paired devices">
        <DataTable
          label="Paired devices"
          rows={list.data?.data.content}
          rowKey={(device) => device.id ?? ""}
          loading={list.isPending}
          error={list.error}
          onRetry={() => void list.refetch()}
          empty={`No till or kitchen screen is paired to ${locationName} yet.`}
          columns={[
            {
              id: "name",
              header: "Name",
              cell: (device) => (
                <span className="flex flex-wrap items-center gap-2">
                  <b>{name(device)}</b>
                  {device.pinLockedAt ? (
                    <Chip tone="bad">
                      Locked after wrong PINs,{" "}
                      {deviceDay(device.pinLockedAt, now, timeZone, true)}
                    </Chip>
                  ) : null}
                </span>
              ),
            },
            {
              id: "kind",
              header: "Kind",
              cell: (device) => enumLabel(device.kind, deviceKinds),
            },
            {
              id: "seen",
              header: "Last seen",
              cell: (device) => {
                const { label, tone } = lastSeen(device, now, timeZone);
                return <Chip tone={tone}>{label}</Chip>;
              },
            },
            {
              id: "paired",
              header: "Paired by",
              cell: (device) => (
                <span className="text-mut">
                  {[
                    device.pairedByName,
                    deviceDay(device.pairedAt, now, timeZone),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              ),
            },
            {
              id: "actions",
              header: "Actions",
              hiddenHeader: true,
              numeric: true,
              cell: (device) => (
                <span className="inline-flex flex-wrap justify-end gap-2">
                  {device.pinLockedAt ? (
                    <Button
                      variant="dark"
                      aria-label={`Unlock ${name(device)}`}
                      busy={unlocking === device.id}
                      disabled={unlocking !== undefined}
                      onClick={() => void unlock(device)}
                    >
                      Unlock
                    </Button>
                  ) : null}
                  <Button
                    variant="danger"
                    aria-label={`Unpair ${name(device)}`}
                    onClick={() => {
                      gone.current = false;
                      setUnpairing(device);
                    }}
                  >
                    Unpair
                  </Button>
                </span>
              ),
            },
          ]}
        />
      </Card>
      <p className="text-mut max-w-[70ch] text-sm">
        Pairing gives you a code to type on the device. Unpairing signs it out
        at once; orders a till has not sent yet stay on that till until it is
        paired again. Five wrong PINs lock a till until a manager or an owner
        unlocks it here.
      </p>
      <CallerId locationId={locationId} />
      {pairing ? (
        <PairDevice
          locationId={locationId}
          timeZone={timeZone}
          finalFocus={pairButton}
          onClose={() => {
            setPairing(false);
            void list.refetch();
            void allowance.refetch();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={unpairing !== undefined}
        title={`Unpair ${name(unpairing)}?`}
        action="Unpair"
        busyAction="Unpairing…"
        busy={busy}
        error={failure}
        errorTitle="Not unpaired"
        finalFocus={() => (gone.current ? heading.current : true)}
        onConfirm={() => void unpair()}
        onClose={close}
      >
        <p>
          {unpairing?.kind === "TILL"
            ? "It is signed out at once. Orders it has not sent yet stay on it until it is paired again."
            : unpairing?.kind === "TILL_LINK"
              ? "It is signed out at once, and orders from the other till stop coming here."
              : unpairing?.kind === "ORDER_READER"
                ? "It is signed out at once, and orders that come by email stop coming here."
                : "It is signed out at once and shows no more orders."}{" "}
          To use it again, pair it with a new code.
        </p>
      </ConfirmDialog>
    </div>
  );
}

"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import { useListDevices } from "@/api/generated/endpoints/device-controller/device-controller";
import {
  changeEmailOrderSources,
  getGetEmailOrderSourcesQueryKey,
  useGetEmailOrderSources,
} from "@/api/generated/endpoints/email-order-source-controller/email-order-source-controller";
import type {
  EmailOrderSourcesRequest,
  EmailSource,
} from "@/api/generated/model";
import { linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Segmented } from "@/components/admin/segmented";
import { formatDate } from "@/lib/format";
import { emailsBringOrders } from "./kitchen/pair-device";

type Mode = EmailOrderSourcesRequest["website"];
type Place = keyof EmailOrderSourcesRequest;

const places: readonly { id: Place; name: string }[] = [
  { id: "website", name: "Other website" },
  { id: "doordash", name: "DoorDash" },
  { id: "grubhub", name: "Grubhub" },
];

const modes: readonly { value: Mode; label: string }[] = [
  { value: "OFF", label: "Off" },
  { value: "LIST_ONLY", label: "Test" },
  { value: "LIVE", label: "On" },
];

/**
 * Which places' order emails bring orders in at a location (KAN-444). A choice
 * counts at once, and orders that are here already stay.
 */
export function EmailSources({
  locationId,
  timeZone,
}: {
  locationId: string;
  timeZone: string | undefined;
}) {
  const saved = useGetEmailOrderSources(locationId);
  const reading = emailsBringOrders(saved.data?.data);
  const devices = useListDevices(
    locationId,
    { size: 50 },
    { query: { enabled: reading } },
  );
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();

  if (saved.isPending)
    return (
      <p role="status" className="text-mut">
        Loading email orders…
      </p>
    );
  if (saved.isError)
    return (
      <ProblemNotice
        title="Email orders could not be loaded"
        error={saved.error}
        onRetry={() => void saved.refetch()}
      />
    );
  const read = saved.data;
  const modeOf = (place: Place): Mode => read.data[place]?.mode ?? "OFF";

  async function choose(place: Place, mode: Mode) {
    if (mode === modeOf(place)) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const response = await changeEmailOrderSources(
        locationId,
        {
          website: modeOf("website"),
          doordash: modeOf("doordash"),
          grubhub: modeOf("grubhub"),
          [place]: mode,
        },
        ifMatch(etagOf(read)),
      );
      queries.setQueryData(
        getGetEmailOrderSourcesQueryKey(locationId),
        response,
      );
    } catch (error) {
      // Somebody else may have chosen meanwhile: what counts now is shown.
      await saved.refetch();
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="max-w-3xl">
      <CardHead
        title="Email orders"
        sub="Turn order emails into orders on your POS and KDS."
      />
      {failure ? (
        <div className="px-4 pb-3">
          <ProblemNotice title="Not saved" error={failure} />
        </div>
      ) : null}
      {reading &&
      devices.data &&
      !devices.data.data.content?.some(
        ({ kind }) => kind === "ORDER_READER",
      ) ? (
        <div className="px-4 pb-3">
          <Notice tone="warn" quiet>
            <p>
              Importer not connected.{" "}
              <Link
                href={`/admin/settings?location=${locationId}&tab=devices`}
                className={linkClass}
              >
                Create device code
              </Link>
            </p>
          </Notice>
        </div>
      ) : null}
      <ul aria-label="Email orders" className="m-0 list-none p-0">
        {places.map(({ id, name }) => {
          const mode = modeOf(id);
          const state = stateText(read.data[id], timeZone);
          return (
            <li
              key={id}
              className="border-line flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-4 py-3"
            >
              <div>
                <b className="block">{name}</b>
                {state ? (
                  <span className="text-mut text-sm">{state}</span>
                ) : null}
              </div>
              <Segmented
                label={name}
                value={mode}
                options={modes.map((one) => ({ ...one, disabled: busy }))}
                onChange={(next) => void choose(id, next)}
              />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** What the choice does now, where its name does not say it. */
const stateText = (
  source: EmailSource | undefined,
  timeZone: string | undefined,
) =>
  source?.mode === "LIST_ONLY"
    ? "Emails are checked, but no orders are created."
    : source?.mode === "LIVE" && source.since
      ? `On since ${formatDate(source.since, timeZone, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })}`
      : undefined;

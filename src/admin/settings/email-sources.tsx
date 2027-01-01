"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import {
  changeEmailOrderSources,
  getGetEmailOrderSourcesQueryKey,
  useGetEmailOrderSources,
} from "@/api/generated/endpoints/email-order-source-controller/email-order-source-controller";
import type {
  EmailOrderSourcesRequest,
  EmailSource,
} from "@/api/generated/model";
import { Card, CardHead } from "@/components/admin/card";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Segmented } from "@/components/admin/segmented";
import { formatDate } from "@/lib/format";

type Mode = EmailOrderSourcesRequest["website"];
type Place = keyof EmailOrderSourcesRequest;

const places: readonly { id: Place; name: string }[] = [
  { id: "website", name: "Your other website" },
  { id: "doordash", name: "DoorDash" },
  { id: "grubhub", name: "Grubhub" },
];

const modes: readonly { value: Mode; label: string }[] = [
  { value: "OFF", label: "Off" },
  { value: "LIST_ONLY", label: "List only" },
  { value: "LIVE", label: "Live" },
];

const meaning: Record<Mode, string> = {
  OFF: "Its emails are left alone.",
  LIST_ONLY: "Its emails are read and compared, and no order is made.",
  LIVE: "Its new orders show on your tills and kitchen screens.",
};

/**
 * Which places' order emails bring orders in at a location (KAN-444). A choice
 * counts at once, and orders that are here already stay.
 */
export function EmailSources({
  locationId,
  locationName,
  timeZone,
}: {
  locationId: string;
  locationName: string;
  timeZone: string | undefined;
}) {
  const saved = useGetEmailOrderSources(locationId);
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();

  if (saved.isPending)
    return (
      <p role="status" className="text-mut">
        Loading the orders that come by email…
      </p>
    );
  if (saved.isError)
    return (
      <ProblemNotice
        title="The orders that come by email could not be loaded"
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
        title="Orders that come by email"
        sub={`What ${locationName} does with the order emails of other places. A choice counts at once.`}
      />
      {failure ? (
        <div className="px-4 pb-3">
          <ProblemNotice title="Not saved" error={failure} />
        </div>
      ) : null}
      <ul aria-label="Orders that come by email" className="m-0 list-none p-0">
        {places.map(({ id, name }) => {
          const mode = modeOf(id);
          return (
            <li
              key={id}
              className="border-line flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-4 py-3"
            >
              <div>
                <b className="block">{name}</b>
                <span className="text-mut text-sm">
                  {meaning[mode]}
                  {sinceText(read.data[id], timeZone)}
                </span>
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

const sinceText = (
  source: EmailSource | undefined,
  timeZone: string | undefined,
) =>
  source?.mode === "LIVE" && source.since
    ? ` Live since ${formatDate(source.since, timeZone, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })}.`
    : "";

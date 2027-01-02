"use client";

import { useEffect, useState } from "react";
import {
  closeLocationEarly,
  reopenLocation,
} from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import type { AdminLocation, LocationSummary } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Notice } from "@/components/admin/notice";
import {
  type PauseChoice,
  pauseChoices,
  pausedUntil,
  pauseUntil,
  untilWords,
} from "../../orders/order-alerts";
import { Refusal, type Shared } from "./use-save";

/**
 * Stops online orders for a while, as the order list's own pause does. It
 * ends by itself, or with "Open again".
 */
export function Pause({
  place,
  summary,
  shared,
}: {
  place: AdminLocation;
  /** The location as guests see it now: open or closed, and until when. */
  summary: LocationSummary | undefined;
  shared: Shared;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const [busy, setBusy] = useState<PauseChoice | "open">();
  const [failure, setFailure] = useState<unknown>();
  const until = pausedUntil(place.closedUntil, now);

  async function change(choice: PauseChoice | "open") {
    if (busy) return;
    setBusy(choice);
    setFailure(undefined);
    try {
      shared.apply(
        choice === "open"
          ? await reopenLocation(place.id ?? "")
          : await closeLocationEarly(place.id ?? "", {
              until: pauseUntil(choice, new Date(), {
                ...summary,
                timeZone: place.timeZone ?? summary?.timeZone,
              }).toISOString(),
            }),
      );
      setNow(Date.now());
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Card aria-labelledby="pause-title">
      <CardHead id="pause-title" title="Pause online ordering" />
      <div className="grid gap-3 px-4 pb-4">
        {failure ? (
          <Refusal
            title={
              until
                ? "Online ordering is still paused"
                : "Online ordering was not paused"
            }
            error={failure}
          />
        ) : null}
        {until ? (
          <>
            <Notice tone="warn">
              <p>
                <b>
                  Online ordering is paused until{" "}
                  {untilWords(until, now, place.timeZone)}.
                </b>
              </p>
            </Notice>
            <Button
              variant="dark"
              className="justify-self-start"
              busy={busy === "open"}
              onClick={() => void change("open")}
            >
              Resume online ordering
            </Button>
          </>
        ) : (
          <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
            <legend className="sr-only">Pause online ordering for</legend>
            {pauseChoices.map(([choice, label]) => (
              <Button
                key={choice}
                variant="outline"
                busy={busy === choice}
                disabled={busy !== undefined}
                onClick={() => void change(choice)}
              >
                {label}
              </Button>
            ))}
          </fieldset>
        )}
      </div>
    </Card>
  );
}

"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import {
  getAdminLocation,
  replaceLocationHours,
} from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import type { AdminLocation, LocationSummary } from "@/api/generated/model";
import { Button, IconButton, linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { inputClass } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { Switch } from "@/components/admin/switch";
import { useUnsavedChanges } from "../../use-unsaved-changes";
import {
  checkWeek,
  type Day,
  dayName,
  days,
  pastMidnight,
  sameWeek,
  type Times,
  type Week,
  weekOf,
  windowsOf,
} from "./location-rules";
import { type Shared, useSave } from "./use-save";

const MOST_TIMES = 3;
const nth = ["", "second ", "third "];

/** The hours a day starts with when it is switched to open. */
function startingTimes(week: Week): Times {
  const other = days.flatMap((day) => week[day])[0];
  return other ? { ...other } : { opens: "11:00", closes: "21:00" };
}

/**
 * The week's opening hours. A day can open more than once, and a closing
 * time at or before the opening time is the next day's.
 */
export function Hours({
  place,
  others,
  shared,
}: {
  place: AdminLocation;
  /** The person's other locations, to copy these hours to. */
  others: readonly LocationSummary[];
  shared: Shared;
}) {
  const base = weekOf(place.weeklyHours);
  // Nothing typed yet shows the saved week, also after it is read again.
  const [typed, setTyped] = useState<Week>();
  const week = typed ?? base;
  const dirty = typed !== undefined && !sameWeek(typed, base);
  useUnsavedChanges(dirty);
  const save = useSave(shared.refresh);
  const [checked, setChecked] = useState(false);
  const problems = checkWeek(week);
  const [copyTo, setCopyTo] = useState<LocationSummary>();
  const [copying, setCopying] = useState(false);
  const [copyFailure, setCopyFailure] = useState<unknown>();
  const [copied, setCopied] = useState<string>();

  function change(day: Day, list: Times[]) {
    save.touched();
    setCopied(undefined);
    setTyped({ ...week, [day]: list });
  }

  async function submit() {
    setChecked(true);
    if (Object.keys(problems).length > 0) return;
    await save.run(async () => {
      const response = await replaceLocationHours(
        place.id ?? "",
        { windows: windowsOf(week) },
        ifMatch(shared.etag),
      );
      shared.apply(response);
      setTyped(undefined);
      setChecked(false);
    });
  }

  async function copy(to: LocationSummary) {
    setCopying(true);
    setCopyFailure(undefined);
    try {
      // The other location's own version, read now: its hours are replaced
      // whole, and a change made there this moment is not written over.
      const theirs = await getAdminLocation(to.id ?? "");
      await replaceLocationHours(
        to.id ?? "",
        { windows: windowsOf(base) },
        ifMatch(etagOf(theirs)),
      );
      setCopied(to.name ?? "the other location");
      setCopyTo(undefined);
    } catch (error) {
      setCopyFailure(error);
    } finally {
      setCopying(false);
    }
  }

  const buffer = place.lastOrderBufferMinutes ?? 0;
  return (
    <Card aria-labelledby="hours-title">
      <CardHead
        id="hours-title"
        title={`Opening hours · ${place.name ?? ""}`}
        sub={`Online ordering opens and closes with these hours. ${
          buffer > 0
            ? `The last order is taken ${buffer} minute${buffer === 1 ? "" : "s"} before closing.`
            : "Orders are taken until closing."
        }`}
      />
      <div className="grid gap-3 px-4 pb-4">
        {save.notices}
        <ul className="border-line m-0 list-none border-t p-0">
          {days.map((day) => {
            const list = week[day];
            const name = dayName(day);
            const problem = checked ? problems[day] : undefined;
            return (
              <li
                key={day}
                className="border-line grid gap-x-3 gap-y-1 border-b py-1.5 sm:grid-cols-[10.5rem_1fr]"
              >
                <div className="flex items-center justify-between gap-2 sm:justify-start">
                  <b className="sm:w-28">{name}</b>
                  <Switch
                    label={`Open on ${name}`}
                    checked={list.length > 0}
                    onClick={() =>
                      change(day, list.length > 0 ? [] : [startingTimes(week)])
                    }
                  />
                </div>
                <div className="grid content-center gap-1.5">
                  {list.length === 0 ? (
                    <span className="text-mut">Closed</span>
                  ) : null}
                  {list.map((times, index) => (
                    <div
                      // biome-ignore lint/suspicious/noArrayIndexKey: opening times have no identity but their place
                      key={index}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <input
                        type="time"
                        aria-label={`${name} ${nth[index]}opens`}
                        aria-invalid={problem ? true : undefined}
                        value={times.opens}
                        onChange={(event) =>
                          change(
                            day,
                            list.map((one, at) =>
                              at === index
                                ? { ...one, opens: event.target.value }
                                : one,
                            ),
                          )
                        }
                        className={`${inputClass} max-w-36`}
                      />
                      <span className="text-mut">to</span>
                      <input
                        type="time"
                        aria-label={`${name} ${nth[index]}closes`}
                        aria-invalid={problem ? true : undefined}
                        value={times.closes}
                        onChange={(event) =>
                          change(
                            day,
                            list.map((one, at) =>
                              at === index
                                ? { ...one, closes: event.target.value }
                                : one,
                            ),
                          )
                        }
                        className={`${inputClass} max-w-36`}
                      />
                      {pastMidnight(times) ? (
                        <span className="text-mut text-sm">the next day</span>
                      ) : null}
                      {index > 0 ? (
                        <IconButton
                          label={`Remove ${name}’s ${nth[index]}opening time`}
                          onClick={() =>
                            change(
                              day,
                              list.filter((_, at) => at !== index),
                            )
                          }
                        >
                          <X aria-hidden className="size-4" />
                        </IconButton>
                      ) : null}
                    </div>
                  ))}
                  {list.length > 0 && list.length < MOST_TIMES ? (
                    <button
                      type="button"
                      className={`${linkClass} justify-self-start`}
                      aria-label={`Add another opening time on ${name}`}
                      onClick={() =>
                        change(day, [...list, { opens: "", closes: "" }])
                      }
                    >
                      Add another opening time
                    </button>
                  ) : null}
                  {problem ? (
                    <p
                      role="alert"
                      className="text-badtx text-sm font-semibold"
                    >
                      {problem}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="dark" busy={save.busy} onClick={() => void submit()}>
            {save.busy ? "Saving…" : "Save opening hours"}
          </Button>
          {others.map((other) => (
            <Button
              key={other.id}
              variant="outline"
              disabled={dirty}
              onClick={() => {
                setCopied(undefined);
                setCopyFailure(undefined);
                setCopyTo(other);
              }}
            >
              Copy to {other.name}
            </Button>
          ))}
          {dirty && others.length > 0 ? (
            <span className="text-mut text-sm">
              Save these hours before copying them.
            </span>
          ) : null}
          {save.saved && !dirty ? (
            <Notice tone="ok" className="py-2">
              <p>Saved. Your site shows the new hours.</p>
            </Notice>
          ) : null}
          {copied ? (
            <Notice tone="ok" className="py-2">
              <p>{copied} now has these opening hours.</p>
            </Notice>
          ) : null}
        </div>
      </div>
      <ConfirmDialog
        open={copyTo !== undefined}
        title={`Copy these hours to ${copyTo?.name ?? ""}?`}
        action="Copy the hours"
        busyAction="Copying…"
        variant="dark"
        busy={copying}
        error={copyFailure}
        errorTitle="Not copied"
        onConfirm={() => copyTo && void copy(copyTo)}
        onClose={() => setCopyTo(undefined)}
      >
        <p>
          The whole week at {copyTo?.name} is replaced with {place.name}’s saved
          hours. Its special days stay as they are.
        </p>
      </ConfirmDialog>
    </Card>
  );
}

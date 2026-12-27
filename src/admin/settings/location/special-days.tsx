"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  removeSpecialHours,
  setSpecialHours,
} from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import {
  getListLocationsQueryKey,
  useGetLocation,
} from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import type { AdminLocation } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input, inputClass } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { Pick } from "@/components/admin/pick";
import { ProblemNotice } from "@/components/admin/problem-notice";
import {
  comingDays,
  dateWords,
  NOTE_MAX,
  pastMidnight,
  type SpecialDay,
  specialOf,
  specialProblem,
  specialWords,
  type Times,
  todayIn,
  weekOf,
} from "./location-rules";
import { Refusal } from "./use-save";

type Draft = { date: string; closed: boolean; times: Times; note: string };
const emptyDraft: Draft = {
  date: "",
  closed: true,
  times: { opens: "11:00", closes: "15:00" },
  note: "",
};

/**
 * The dates whose hours replace the weekly ones: a holiday closure, a short
 * day, a late night. Days that are over are not listed.
 */
export function SpecialDays({ place }: { place: AdminLocation }) {
  const locationId = place.id ?? "";
  const zone = place.timeZone ?? "UTC";
  const queries = useQueryClient();
  // Staff read special days where guests do: the coming month's.
  const listed = useGetLocation(locationId);
  // A day set this visit shows at once, also one further ahead than a month.
  const [mine, setMine] = useState<SpecialDay[]>([]);
  const [gone, setGone] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [removing, setRemoving] = useState<SpecialDay>();
  const [removeFailure, setRemoveFailure] = useState<unknown>();

  const now = new Date();
  const today = todayIn(zone, now);
  const week = weekOf(place.weeklyHours);
  const fromBackend = (listed.data?.data.specialHours ?? [])
    .map(specialOf)
    .filter((day): day is SpecialDay => day !== undefined);
  const coming = comingDays([...fromBackend, ...mine], zone, now).filter(
    (day) => !gone.includes(day.date),
  );

  function changed() {
    // Guests' pages and the shell's "Open now" line read the same hours.
    void listed.refetch();
    void queries.invalidateQueries({
      queryKey: getListLocationsQueryKey().slice(0, 1),
    });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const wrong = specialProblem(draft, today);
    setProblem(wrong);
    if (wrong) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const note = draft.note.trim();
      await setSpecialHours(locationId, draft.date, {
        ...(draft.closed
          ? {}
          : {
              opensAt: `${draft.times.opens}:00`,
              closesAt: `${draft.times.closes}:00`,
            }),
        ...(note ? { note } : {}),
      });
      const day: SpecialDay = {
        date: draft.date,
        ...(draft.closed ? {} : { times: draft.times }),
        ...(note ? { note } : {}),
      };
      setMine((before) => [
        ...before.filter((one) => one.date !== day.date),
        day,
      ]);
      setGone((before) => before.filter((date) => date !== day.date));
      setDraft(undefined);
      changed();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  async function remove(day: SpecialDay) {
    setBusy(true);
    setRemoveFailure(undefined);
    try {
      await removeSpecialHours(locationId, day.date);
      setMine((before) => before.filter((one) => one.date !== day.date));
      setGone((before) => [...before, day.date]);
      setRemoving(undefined);
      changed();
    } catch (error) {
      setRemoveFailure(error);
    } finally {
      setBusy(false);
    }
  }

  const replaces =
    draft && coming.some((day) => day.date === draft.date)
      ? "This date already has special hours. Saving replaces them."
      : undefined;

  return (
    <Card aria-labelledby="special-title">
      <CardHead
        id="special-title"
        title="Special days"
        sub="On these dates the hours here replace the weekly ones."
      >
        {draft ? null : (
          <Button
            small
            variant="outline"
            onClick={() => {
              setProblem(undefined);
              setFailure(undefined);
              setDraft(emptyDraft);
            }}
          >
            Add a day
          </Button>
        )}
      </CardHead>
      <div className="grid gap-3 px-4 pb-4">
        {draft ? (
          <form
            onSubmit={save}
            noValidate
            aria-label="Add a special day"
            className="border-line bg-soft grid gap-3 rounded-md border p-3"
          >
            {failure ? <Refusal title="Not saved" error={failure} /> : null}
            <Field label="Date" hint={replaces} error={problem}>
              {(field) => (
                <Input
                  {...field}
                  type="date"
                  min={today}
                  value={draft.date}
                  onChange={(event) =>
                    setDraft({ ...draft, date: event.target.value })
                  }
                  className="max-w-56"
                />
              )}
            </Field>
            <Pick
              label="That day"
              value={draft.closed ? "closed" : "open"}
              onChange={(value) =>
                setDraft({ ...draft, closed: value === "closed" })
              }
              options={[
                { value: "closed", label: "Closed all day" },
                { value: "open", label: "Open at other hours" },
              ]}
            />
            {draft.closed ? null : (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="time"
                  aria-label="Opens"
                  value={draft.times.opens}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      times: { ...draft.times, opens: event.target.value },
                    })
                  }
                  className={`${inputClass} max-w-36`}
                />
                <span className="text-mut">to</span>
                <input
                  type="time"
                  aria-label="Closes"
                  value={draft.times.closes}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      times: { ...draft.times, closes: event.target.value },
                    })
                  }
                  className={`${inputClass} max-w-36`}
                />
                {pastMidnight(draft.times) ? (
                  <span className="text-mut text-sm">the next day</span>
                ) : null}
              </div>
            )}
            <Field
              label="Note for guests (optional)"
              hint="Such as “Closed for the holiday”."
            >
              {(field) => (
                <Input
                  {...field}
                  maxLength={NOTE_MAX}
                  value={draft.note}
                  onChange={(event) =>
                    setDraft({ ...draft, note: event.target.value })
                  }
                />
              )}
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="dark" busy={busy}>
                {busy ? "Saving…" : "Save the day"}
              </Button>
              <Button variant="ghost" onClick={() => setDraft(undefined)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : null}

        {listed.isError ? (
          <ProblemNotice
            title="The special days could not be loaded"
            error={listed.error}
            onRetry={() => void listed.refetch()}
          />
        ) : listed.isPending ? (
          <p role="status" className="text-mut">
            Loading the special days…
          </p>
        ) : coming.length === 0 ? (
          <p className="text-mut">
            No special days are coming up. The weekly hours apply every day.
          </p>
        ) : (
          <ul className="m-0 grid list-none gap-0 p-0">
            {coming.map((day) => {
              const words = specialWords(day, week);
              const name = dateWords(day.date, today);
              return (
                <li
                  key={day.date}
                  className="border-line flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t py-2"
                >
                  <div className="min-w-0">
                    <b className="block">{name}</b>
                    <span className="text-mut text-sm">
                      {words.text}
                      {day.note ? ` · ${day.note}` : ""}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Chip tone={words.tone}>{words.label}</Chip>
                    <Button
                      small
                      variant="ghost"
                      aria-label={`Remove ${name}`}
                      onClick={() => {
                        setRemoveFailure(undefined);
                        setRemoving(day);
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Notice tone="info" quiet>
          <p>
            This list shows the coming month. A day set further ahead is saved
            and appears here when it is within a month.
          </p>
        </Notice>
      </div>
      <ConfirmDialog
        open={removing !== undefined}
        title={`Remove ${removing ? dateWords(removing.date, today) : ""}?`}
        action="Remove the day"
        busyAction="Removing…"
        busy={busy}
        error={removeFailure}
        errorTitle="Not removed"
        onConfirm={() => removing && void remove(removing)}
        onClose={() => setRemoving(undefined)}
      >
        <p>The weekly hours apply on that date again.</p>
      </ConfirmDialog>
    </Card>
  );
}

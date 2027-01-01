"use client";

import { useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import {
  changeTimeClockSettings,
  useGetTimeClockSettings,
} from "@/api/generated/endpoints/time-sheet-controller/time-sheet-controller";
import type { TimeClockSettings } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DetailList } from "@/components/admin/detail-list";
import { Check, Field, Input, Select } from "@/components/admin/field";
import { ProblemNotice } from "@/components/admin/problem-notice";

type Day = TimeClockSettings["weekStartsOn"];
const days: Record<Day, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};
const WEEK_HOURS = 168;

const breaksText = ({ paidBreaks, unpaidBreaks }: TimeClockSettings) =>
  paidBreaks && unpaidBreaks
    ? "Paid and unpaid"
    : paidBreaks
      ? "Paid only"
      : unpaidBreaks
        ? "Unpaid only"
        : "None";

/** How the location counts a week. The owner changes it, a manager reads it. */
export function ClockSettings({
  locationId,
  owner,
  onDone,
}: {
  locationId: string;
  owner: boolean;
  onDone: (note: string) => void;
}) {
  const read = useGetTimeClockSettings(locationId);
  const now = read.data?.data;
  const [form, setForm] = useState<TimeClockSettings & { after: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [wrong, setWrong] = useState<string>();
  const change = (next: Partial<NonNullable<typeof form>>) => {
    setForm((form) => form && { ...form, ...next });
    setWrong(undefined);
    setError(undefined);
  };

  async function save() {
    if (!form) return;
    const { after, overtimeAfterHours: on, ...rest } = form;
    const hours = /^\d{1,3}$/.test(after.trim()) ? Number(after) : 0;
    if (on !== undefined && (hours < 1 || hours > WEEK_HOURS))
      return setWrong(`Enter whole hours, from 1 to ${WEEK_HOURS}.`);
    setBusy(true);
    setError(undefined);
    try {
      await changeTimeClockSettings(
        locationId,
        { ...rest, ...(on === undefined ? {} : { overtimeAfterHours: hours }) },
        ifMatch(etagOf(read.data)),
      );
      await read.refetch();
      setForm(undefined);
      onDone("The settings were saved.");
    } catch (failure) {
      setError(failure);
      // The next try carries the newer version.
      void read.refetch();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card aria-labelledby="clock-settings">
      <CardHead
        id="clock-settings"
        title="How hours are counted"
        sub="A shift counts on the day it began, also when it goes on past midnight."
      >
        {owner && now ? (
          <Button
            small
            onClick={() => {
              setError(undefined);
              setWrong(undefined);
              setForm({
                ...now,
                after: String(now.overtimeAfterHours ?? 40),
              });
            }}
          >
            Change
          </Button>
        ) : null}
      </CardHead>
      {now ? (
        <DetailList
          rows={[
            ["Week starts on", days[now.weekStartsOn]],
            [
              "Overtime",
              now.overtimeAfterHours
                ? `After ${now.overtimeAfterHours} hours in a week`
                : "Off",
            ],
            ["Breaks on the till", breaksText(now)],
            ...(owner
              ? []
              : [["Who changes it", "Only the owner."] as [string, string]]),
          ]}
        />
      ) : read.isError ? (
        <div className="px-4 pb-4">
          <ProblemNotice
            title="The settings could not be loaded"
            error={read.error}
            onRetry={() => void read.refetch()}
          />
        </div>
      ) : (
        <p role="status" className="text-mut px-4 pb-4">
          Loading the settings…
        </p>
      )}
      <ConfirmDialog
        open={form !== undefined}
        title="How hours are counted"
        action="Save"
        busyAction="Saving…"
        variant="dark"
        busy={busy}
        error={error}
        onClose={() => setForm(undefined)}
        onConfirm={() => void save()}
        fields={
          form ? (
            <div className="grid gap-3">
              <Field label="Week starts on">
                {(field) => (
                  <Select
                    {...field}
                    value={form.weekStartsOn}
                    onChange={(event) =>
                      change({ weekStartsOn: event.target.value as Day })
                    }
                  >
                    {Object.entries(days).map(([value, name]) => (
                      <option key={value} value={value}>
                        {name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Check
                label="Count overtime"
                checked={form.overtimeAfterHours !== undefined}
                onChange={(event) =>
                  change({
                    overtimeAfterHours: event.target.checked ? 40 : undefined,
                  })
                }
              />
              {form.overtimeAfterHours !== undefined ? (
                <Field
                  label="Overtime after this many hours in a week"
                  error={wrong}
                >
                  {(field) => (
                    <Input
                      {...field}
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={3}
                      value={form.after}
                      onChange={(event) =>
                        change({ after: event.target.value })
                      }
                    />
                  )}
                </Field>
              ) : null}
              <Check
                label="Paid breaks on the till"
                checked={form.paidBreaks}
                onChange={(event) =>
                  change({ paidBreaks: event.target.checked })
                }
              />
              <Check
                label="Unpaid breaks on the till"
                checked={form.unpaidBreaks}
                onChange={(event) =>
                  change({ unpaidBreaks: event.target.checked })
                }
              />
            </div>
          ) : null
        }
      >
        <p>Weeks of the past are then counted this way too.</p>
      </ConfirmDialog>
    </Card>
  );
}

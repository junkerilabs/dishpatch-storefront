"use client";

import { PlusIcon, TrashIcon } from "lucide-react";
import { useState } from "react";
import { etagOf, ifMatch } from "@/api/etag";
import {
  addTimeEntry,
  correctTimeEntry,
  removeTimeEntry,
  useGetTimeEntry,
} from "@/api/generated/endpoints/time-sheet-controller/time-sheet-controller";
import type {
  ShiftTimes,
  TeamMember,
  TimeEntryChange,
  TimeEntryDetailResponse,
  TimePunch,
} from "@/api/generated/model";
import { Button, IconButton } from "@/components/admin/button";
import { Chip } from "@/components/admin/chip";
import { Field, Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isEditConflict } from "../problems";
import {
  addDays,
  checkShift,
  dayText,
  emptyShift,
  endsNextDay,
  hoursText,
  problemHelp,
  type ShiftErrors,
  type ShiftForm,
  shiftFormOf,
  timeOn,
  timeRefusal,
} from "./time-rules";

const MAX_REASON = 200;

/** Which shift the dialog is about: one on the sheet, or one to add. */
export type Asked = { entryId: string } | { add: true; userId?: string };

/**
 * One shift: its times, what was pressed, and who changed it. A manager
 * corrects it here, always with a reason, and the old times stay readable.
 */
export function ShiftDialog({
  asked,
  withBreaks,
  withTips,
  locationId,
  timeZone,
  today,
  team,
  ownId,
  owner,
  onDone,
  onClose,
}: {
  asked: Asked;
  /** Whether the restaurant has breaks, so one can be added. */
  withBreaks: boolean;
  /** Whether the till asks for the cash tips of a shift. */
  withTips: boolean;
  locationId: string;
  timeZone: string;
  today: string;
  team: readonly TeamMember[];
  /** Whoever is signed in. */
  ownId: string | undefined;
  /** An owner may correct their own hours too. */
  owner: boolean;
  /** Says how it ended, and reads the time sheet again. */
  onDone: (note: string) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="max-h-[92dvh] gap-4 overflow-y-auto rounded-lg p-5 text-[15px] sm:max-w-xl">
        {"add" in asked ? (
          <>
            <Head
              title="Add a shift"
              text="For somebody who worked and never clocked in."
            />
            <Form
              start={emptyShift(today, asked.userId)}
              withBreaks={withBreaks}
              withTips={withTips}
              timeZone={timeZone}
              today={today}
              // A manager can't add hours of their own.
              team={team.filter(({ userId }) => owner || userId !== ownId)}
              action="Add the shift"
              busy={busy}
              setBusy={setBusy}
              onClose={onClose}
              save={async (times, reason, userId) => {
                await addTimeEntry(locationId, { userId, times, reason });
                onDone("The shift was added.");
              }}
            />
          </>
        ) : (
          <One
            entryId={asked.entryId}
            withBreaks={withBreaks}
            withTips={withTips}
            today={today}
            mine={(userId) => !owner && userId === ownId}
            busy={busy}
            setBusy={setBusy}
            onDone={onDone}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const Head = ({ title, text }: { title: string; text: string }) => (
  <DialogHeader>
    <DialogTitle className="font-heading text-xl leading-[1.08] font-extrabold tracking-[-0.025em]">
      {title}
    </DialogTitle>
    <DialogDescription className="text-ink2 text-sm">{text}</DialogDescription>
  </DialogHeader>
);

type Busy = { busy: boolean; setBusy: (busy: boolean) => void };

function One({
  entryId,
  withBreaks,
  withTips,
  today,
  mine,
  busy,
  setBusy,
  onDone,
  onClose,
}: Busy & {
  entryId: string;
  withBreaks: boolean;
  withTips: boolean;
  today: string;
  mine: (userId: string | undefined) => boolean;
  onDone: (note: string) => void;
  onClose: () => void;
}) {
  const read = useGetTimeEntry(entryId, {
    // The version that a change is made to is the one on the screen.
    query: { staleTime: 0, gcTime: 0, refetchOnWindowFocus: false },
  });
  const detail = read.data?.data;
  const entry = detail?.entry;
  if (!detail || !entry)
    return (
      <>
        <Head title="Shift" text="Its times, and what happened to them." />
        {read.isError ? (
          <ProblemNotice
            title="The shift could not be loaded"
            error={read.error}
            onRetry={() => void read.refetch()}
          />
        ) : (
          <p role="status" className="text-mut">
            Loading the shift…
          </p>
        )}
      </>
    );
  const timeZone = detail.timeZone ?? "UTC";
  const version = () => ifMatch(etagOf(read.data));
  const problems = entry.problems ?? [];
  const closed = entry.state === "REMOVED" || mine(entry.userId);
  return (
    <>
      <Head
        title={entry.name ?? "Shift"}
        text={`${dayText(entry.date)} · ${
          entry.state === "FINISHED"
            ? hoursText(entry.workedMinutes)
            : entry.state === "WORKING"
              ? `${hoursText(entry.workedMinutes)} so far`
              : entry.state === "REMOVED"
                ? "Removed"
                : "Adds no hours yet"
        }`}
      />
      {problems.map((problem) => (
        <Notice key={problem} tone="warn" quiet>
          <p>{problemHelp[problem]}</p>
        </Notice>
      ))}
      {entry.state === "REMOVED" ? (
        <Notice tone="info" quiet>
          <p>This shift was taken off the time sheet and adds no hours.</p>
        </Notice>
      ) : mine(entry.userId) ? (
        <Notice tone="info" quiet>
          <p>
            These are your own hours. Another manager or the owner can correct
            them.
          </p>
        </Notice>
      ) : null}
      {closed ? null : (
        <Form
          key={etagOf(read.data)}
          start={shiftFormOf(entry, timeZone)}
          before={entry}
          withBreaks={withBreaks}
          withTips={withTips}
          timeZone={timeZone}
          today={today}
          action="Save the times"
          busy={busy}
          setBusy={setBusy}
          onClose={onClose}
          onNewer={() => void read.refetch()}
          save={async (times, reason) => {
            await correctTimeEntry(entryId, { times, reason }, version());
            onDone("The times were corrected.");
          }}
          remove={async (reason) => {
            await removeTimeEntry(entryId, { reason }, version());
            onDone("The shift was removed.");
          }}
        />
      )}
      <History detail={detail} timeZone={timeZone} />
    </>
  );
}

function Form({
  start,
  before,
  withBreaks,
  withTips,
  timeZone,
  today,
  team,
  action,
  busy,
  setBusy,
  save,
  remove,
  onNewer,
  onClose,
}: Busy & {
  start: ShiftForm;
  before?: TimeEntryDetailResponse["entry"];
  withBreaks: boolean;
  withTips: boolean;
  timeZone: string;
  today: string;
  /** Whom a shift can be added for. */
  team?: readonly TeamMember[];
  action: string;
  save: (times: ShiftTimes, reason: string, userId: string) => Promise<void>;
  remove?: (reason: string) => Promise<void>;
  onNewer?: () => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState(start);
  const [errors, setErrors] = useState<ShiftErrors>({ breaks: {} });
  const [failure, setFailure] = useState<unknown>();
  const [removing, setRemoving] = useState(false);
  const change = (next: Partial<ShiftForm>) => {
    setForm((now) => ({ ...now, ...next }));
    setErrors({ breaks: {} });
    setFailure(undefined);
  };
  const changeBreak = (
    key: string,
    next: Partial<ShiftForm["breaks"][number]>,
  ) =>
    change({
      breaks: form.breaks.map((one) =>
        one.key === key ? { ...one, ...next } : one,
      ),
    });

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setFailure(undefined);
    try {
      await work();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }
  function submit() {
    const { times, errors: found } = checkShift(form, timeZone, before);
    setErrors(found);
    if (times) void run(() => save(times, form.reason.trim(), form.userId));
  }
  function submitRemoval() {
    if (!form.reason.trim())
      return setErrors({ breaks: {}, reason: "Say why it is removed." });
    if (remove) void run(() => remove(form.reason.trim()));
  }

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (removing) submitRemoval();
        else submit();
      }}
    >
      {failure ? (
        <Notice title={removing ? "Not removed" : "Not saved"}>
          <p>{timeRefusal(failure)}</p>
          {isEditConflict(failure) && onNewer ? (
            <Button small className="mt-2" onClick={onNewer}>
              Load the newer version
            </Button>
          ) : null}
        </Notice>
      ) : null}
      {removing ? null : (
        <>
          {team ? (
            <Field label="Who worked" error={errors.userId}>
              {(field) => (
                <Select
                  {...field}
                  value={form.userId}
                  onChange={(event) => change({ userId: event.target.value })}
                >
                  <option value="">Choose a person</option>
                  {team.map(({ userId, name }) => (
                    <option key={userId} value={userId}>
                      {name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
          <div className="grid items-start gap-3 sm:grid-cols-3">
            <Field label="Day" error={errors.day}>
              {(field) => (
                <Input
                  {...field}
                  type="date"
                  max={today}
                  value={form.day}
                  onChange={(event) => change({ day: event.target.value })}
                />
              )}
            </Field>
            <Field label="Clocked in" error={errors.clockedIn}>
              {(field) => (
                <Input
                  {...field}
                  type="time"
                  value={form.clockedIn}
                  onChange={(event) =>
                    change({ clockedIn: event.target.value })
                  }
                />
              )}
            </Field>
            <Field
              label="Clocked out"
              error={errors.clockedOut}
              hint={
                endsNextDay(form)
                  ? `On ${dayText(addDays(form.day, 1))}`
                  : before?.state === "WORKING"
                    ? "Empty while they work"
                    : undefined
              }
            >
              {(field) => (
                <Input
                  {...field}
                  type="time"
                  value={form.clockedOut}
                  onChange={(event) =>
                    change({ clockedOut: event.target.value })
                  }
                />
              )}
            </Field>
          </div>
          {form.breaks.map((one, index) => (
            <fieldset key={one.key} className="grid gap-1.5">
              <legend className="mb-1.5 text-[13px] font-bold">
                Break {index + 1}
              </legend>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  aria-label={`Break ${index + 1}, paid or not`}
                  className="w-auto"
                  value={one.paid ? "paid" : "unpaid"}
                  onChange={(event) =>
                    changeBreak(one.key, {
                      paid: event.target.value === "paid",
                    })
                  }
                >
                  <option value="unpaid">Unpaid</option>
                  <option value="paid">Paid</option>
                </Select>
                <Input
                  type="time"
                  aria-label={`Break ${index + 1} began`}
                  className="w-auto"
                  value={one.from}
                  onChange={(event) =>
                    changeBreak(one.key, { from: event.target.value })
                  }
                />
                <span aria-hidden="true">to</span>
                <Input
                  type="time"
                  aria-label={`Break ${index + 1} ended`}
                  className="w-auto"
                  value={one.to}
                  onChange={(event) =>
                    changeBreak(one.key, { to: event.target.value })
                  }
                />
                <IconButton
                  label={`Remove break ${index + 1}`}
                  onClick={() =>
                    change({
                      breaks: form.breaks.filter(({ key }) => key !== one.key),
                    })
                  }
                >
                  <TrashIcon aria-hidden="true" />
                </IconButton>
              </div>
              {errors.breaks[one.key] ? (
                <p
                  role="alert"
                  className="text-badtx text-[13px] font-semibold"
                >
                  {errors.breaks[one.key]}
                </p>
              ) : null}
            </fieldset>
          ))}
          {withBreaks ? (
            <Button
              small
              className="justify-self-start"
              onClick={() =>
                change({
                  breaks: [
                    ...form.breaks,
                    {
                      key: crypto.randomUUID(),
                      paid: false,
                      from: "",
                      to: "",
                    },
                  ],
                })
              }
            >
              <PlusIcon aria-hidden="true" className="size-4" />
              Add a break
            </Button>
          ) : null}
          {withTips && form.clockedOut ? (
            <Field
              label="Cash tips"
              hint="What they say they kept, without tips on cards."
              error={errors.cashTips}
            >
              {(field) => (
                <Input
                  {...field}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={9}
                  value={form.cashTips}
                  onChange={(event) => change({ cashTips: event.target.value })}
                />
              )}
            </Field>
          ) : null}
        </>
      )}
      <Field
        label={removing ? "Why is it removed?" : "Why?"}
        hint="Kept with the change, for whoever asks later."
        error={errors.reason}
      >
        {(field) => (
          <Input
            {...field}
            maxLength={MAX_REASON}
            autoComplete="off"
            value={form.reason}
            onChange={(event) => change({ reason: event.target.value })}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {remove && !removing ? (
          <Button
            variant="danger"
            className="mr-auto"
            disabled={busy}
            onClick={() => {
              setRemoving(true);
              setErrors({ breaks: {} });
              setFailure(undefined);
            }}
          >
            Remove the shift
          </Button>
        ) : null}
        <Button
          disabled={busy}
          onClick={() => (removing ? setRemoving(false) : onClose())}
        >
          {removing ? "Keep the shift" : "Cancel"}
        </Button>
        <Button
          type="submit"
          variant={removing ? "danger" : "dark"}
          busy={busy}
        >
          {removing ? "Remove it" : action}
        </Button>
      </div>
    </form>
  );
}

const pressed: Record<NonNullable<TimePunch["kind"]>, string> = {
  CLOCK_IN: "Clocked in",
  CLOCK_OUT: "Clocked out",
  START_PAID_BREAK: "Started a paid break",
  START_UNPAID_BREAK: "Started an unpaid break",
  END_BREAK: "Ended a break",
};
const changed: Record<NonNullable<TimeEntryChange["kind"]>, string> = {
  ADDED: "Added",
  CHANGED: "Corrected",
  REMOVED: "Removed",
};

/** "9:00 AM to 5:30 PM, unpaid break 12:00 PM to 12:30 PM" */
function timesText(
  { clockedInAt, clockedOutAt, breaks = [], cashTips }: ShiftTimes,
  day: string | undefined,
  timeZone: string,
) {
  const time = (at: string | undefined, none: string) =>
    timeOn(at, day, timeZone) || none;
  return [
    `${time(clockedInAt, "no clock-in")} to ${time(clockedOutAt, "no clock-out")}`,
    ...breaks.map(
      ({ paid, startedAt, endedAt }) =>
        `${paid ? "paid" : "unpaid"} break ${time(startedAt, "?")} to ${time(endedAt, "not ended")}`,
    ),
    ...(cashTips === undefined ? [] : [`cash tips ${cashTips}`]),
  ].join(", ");
}

function History({
  detail: { entry, punches = [], changes = [] },
  timeZone,
}: {
  detail: TimeEntryDetailResponse;
  timeZone: string;
}) {
  const day = entry?.date;
  return (
    <div className="border-line grid gap-4 border-t pt-4 text-sm">
      <section aria-labelledby="shift-pressed">
        <h3 id="shift-pressed" className="mb-1.5 font-bold">
          What was pressed on the till
        </h3>
        {punches.length === 0 ? (
          <p className="text-mut">Nothing. A manager added this shift.</p>
        ) : (
          <ul className="grid gap-1.5">
            {punches.map((punch) => (
              <li
                key={`${punch.kind}-${punch.at}-${punch.receivedAt}`}
                className="flex flex-wrap items-center gap-x-2 gap-y-1"
              >
                <span>
                  {punch.kind ? pressed[punch.kind] : "Pressed"},{" "}
                  {timeOn(punch.at, day, timeZone)}
                  {punch.cashTips === undefined
                    ? null
                    : `, cash tips ${punch.cashTips}`}
                </span>
                {punch.offline ? (
                  <span className="text-mut">
                    without internet, sent{" "}
                    {timeOn(punch.receivedAt, day, timeZone)}
                  </span>
                ) : null}
                {punch.matched === false ? (
                  <Chip tone="warn">Changed no hours</Chip>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      {changes.length > 0 ? (
        <section aria-labelledby="shift-changes">
          <h3 id="shift-changes" className="mb-1.5 font-bold">
            Corrections
          </h3>
          <ul className="grid gap-3">
            {changes.map(({ kind, byName, at, reason, before, after }) => (
              <li key={at} className="grid gap-0.5">
                <span className="font-semibold">
                  {kind ? changed[kind] : "Corrected"} by{" "}
                  {byName || "somebody who left"},{" "}
                  {timeOn(at, undefined, timeZone)}
                </span>
                <span>“{reason}”</span>
                {before ? (
                  <span className="text-mut">
                    Before: {timesText(before, day, timeZone)}
                  </span>
                ) : null}
                {after ? (
                  <span className="text-mut">
                    After: {timesText(after, day, timeZone)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

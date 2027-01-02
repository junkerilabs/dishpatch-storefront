"use client";

import { useQueryClient } from "@tanstack/react-query";
import { DownloadIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { useGetAdminLocation } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import { getGetLaborCostQueryKey } from "@/api/generated/endpoints/pay-controller/pay-controller";
import {
  getGetTimeClockQueryKey,
  getGetTimeSheetQueryKey,
  useGetTimeClock,
  useGetTimeClockSettings,
  useGetTimeSheet,
} from "@/api/generated/endpoints/time-sheet-controller/time-sheet-controller";
import type {
  ExportTimeSheetParams,
  ExportTimeSheetRows,
  PersonHours,
  TimeClockResponse,
  TimeClockSettings,
  TimeEntryResponse,
  TimeSheetResponse,
} from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Button, LinkButton } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { type Column, DataTable } from "@/components/admin/data-table";
import { FilterSelect } from "@/components/admin/filters";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatMoney } from "@/lib/money";
import { useScreenLocation } from "../locations";
import { LaborCost } from "../pay/labor-cost";
import { atLeast } from "../permissions";
import { problemText } from "../problems";
import { clockIn } from "../promos/promo-rules";
import { useListParams } from "../use-list-params";
import { ClockSettings } from "./clock-settings";
import { FileDialog } from "./file-dialog";
import { PeriodPicker } from "./period-picker";
import { cutWeeksText, type Dates } from "./period-rules";
import { saveTimeSheet } from "./save-file";
import { type Asked, ShiftDialog } from "./shift-dialog";
import {
  daysText,
  dayText,
  hoursText,
  problemTags,
  shortDay,
  timeOn,
  timeText,
  totalsOf,
} from "./time-rules";

/** Who is on the clock changes while a manager looks at it. */
const NOW_AGAIN_MS = 30_000;

/** More weeks than this are too many columns beside each other. */
const MOST_WEEK_COLUMNS = 3;

/** A month of a team. More are a press away, or in the file. */
const SHIFTS_AT_ONCE = 200;

/**
 * Who worked when: who is on the clock now, each person's hours on the days
 * shown, and every shift behind them. All sums are the backend's.
 */
export function TimeSheets() {
  const { params, go } = useListParams({
    // "week" and "weeks" are of older links, which still work.
    filters: ["from", "to", "week", "weeks", "person"],
  });
  const { locationId, location, locations, timeZone, ready } =
    useScreenLocation();
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const owner = atLeast(profile, "OWNER");
  const seesPay = profile?.seesPay === true;
  const queries = useQueryClient();
  const [asked, setAsked] = useState<Asked>();
  const [note, setNote] = useState<string>();

  const { from, to, week, weeks: howMany } = params.filters;
  const filter: Pick<ExportTimeSheetParams, "from" | "to" | "weeks"> =
    from && to
      ? { from, to }
      : { ...(week ? { from: week } : {}), weeks: howMany === "2" ? 2 : 1 };
  const enabled = ready && Boolean(locationId);
  const sheet = useGetTimeSheet(locationId ?? "", filter, {
    query: { enabled, placeholderData: (before) => before },
  });
  const clock = useGetTimeClock(locationId ?? "", {
    query: { enabled, refetchInterval: NOW_AGAIN_MS },
  });
  // Breaks show only where the restaurant has them.
  const rules = useGetTimeClockSettings(locationId ?? "", {
    query: { enabled },
  }).data?.data;
  const withBreaks = Boolean(rules?.paidBreaks || rules?.unpaidBreaks);
  const place = useGetAdminLocation(locationId ?? "", { query: { enabled } });
  // So do cash tips, where the till asks for them.
  const tipsIn =
    rules && rules.asksCashTips !== false
      ? (place.data?.data.currency ?? "USD")
      : undefined;
  const data = sheet.data?.data;
  const zone = data?.timeZone ?? timeZone ?? "UTC";
  const today = clockIn(new Date(), zone).date;
  const dates: Dates | undefined =
    data?.from && data.to ? { from: data.from, to: data.to } : undefined;
  const period = daysText(dates?.from, dates?.to, today);
  const cut =
    dates && data?.overtimeAfterHours !== undefined
      ? cutWeeksText(dates, data.weeks ?? [])
      : undefined;

  const done = (said: string) => {
    setAsked(undefined);
    setNote(said);
    if (!locationId) return;
    void queries.invalidateQueries({
      queryKey: getGetTimeSheetQueryKey(locationId),
    });
    void queries.invalidateQueries({
      queryKey: getGetTimeClockQueryKey(locationId),
    });
    void queries.invalidateQueries({
      queryKey: getGetLaborCostQueryKey(locationId),
    });
  };
  const show = (next: Dates) => {
    setNote(undefined);
    go({ filters: { ...next, week: "", weeks: "" } });
  };

  if (ready && !locationId)
    return (
      <PageMain>
        <PageHeader title="Time sheets" />
        <Notice tone="info" quiet title="No location yet">
          <p>Hours belong to a location, and there is none to show.</p>
        </Notice>
      </PageMain>
    );

  return (
    <PageMain>
      <PageHeader
        title="Time sheets"
        sub={[period, location?.name].filter(Boolean).join(" · ")}
      >
        <div className="flex flex-wrap items-end gap-2">
          <PeriodPicker
            dates={dates}
            today={today}
            weekStartsOn={rules?.weekStartsOn}
            onChange={show}
          />
          <Button variant="dark" onClick={() => setAsked({ add: true })}>
            <PlusIcon aria-hidden="true" className="size-4" />
            Add a shift
          </Button>
        </div>
      </PageHeader>

      {note ? (
        <Notice tone="ok">
          <p>{note}</p>
        </Notice>
      ) : null}

      <NowCard
        clock={clock.data?.data}
        error={clock.error}
        onRetry={() => void clock.refetch()}
        onOpen={(entryId) => setAsked({ entryId })}
      />

      {sheet.isError && !data ? (
        <ProblemNotice
          title="The time sheet could not be loaded"
          error={sheet.error}
          onRetry={() => void sheet.refetch()}
        />
      ) : (
        <>
          <Hours
            data={data}
            withBreaks={withBreaks}
            tipsIn={tipsIn}
            loading={sheet.isPending || sheet.isPlaceholderData}
            onPerson={(person) => go({ filters: { person } })}
            cut={cut}
            file={
              locationId
                ? {
                    locationId,
                    params: filter,
                    period,
                    rules,
                    places: locations.length,
                    seesPay,
                  }
                : undefined
            }
          />
          {seesPay && locationId ? (
            <LaborCost
              locationId={locationId}
              params={filter}
              places={locations.length}
            />
          ) : null}
          <Shifts
            data={data}
            withBreaks={withBreaks}
            tipsIn={tipsIn}
            timeZone={zone}
            loading={sheet.isPending || sheet.isPlaceholderData}
            person={params.filters.person ?? ""}
            onPerson={(person) => go({ filters: { person } })}
            onOpen={(entryId) => setAsked({ entryId })}
          />
        </>
      )}
      {locationId ? (
        <ClockSettings
          key={locationId}
          locationId={locationId}
          owner={owner}
          onDone={done}
        />
      ) : null}
      {asked && locationId ? (
        <ShiftDialog
          asked={asked}
          withBreaks={withBreaks}
          withTips={tipsIn !== undefined}
          locationId={locationId}
          timeZone={zone}
          today={today}
          team={data?.team ?? []}
          ownId={profile?.id}
          owner={owner}
          onDone={done}
          onClose={() => setAsked(undefined)}
        />
      ) : null}
    </PageMain>
  );
}

function NowCard({
  clock,
  error,
  onRetry,
  onOpen,
}: {
  clock: TimeClockResponse | undefined;
  error: unknown;
  onRetry: () => void;
  onOpen: (entryId: string) => void;
}) {
  const zone = clock?.timeZone ?? "UTC";
  const working = clock?.working ?? [];
  const look = clock?.needsLook ?? [];
  const today = clock?.at && clockIn(new Date(clock.at), zone).date;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card aria-labelledby="on-now">
        <CardHead
          id="on-now"
          title="On the clock now"
          sub={clock?.at ? `As of ${timeText(clock.at, zone)}` : undefined}
        >
          {clock ? <Chip tone="ok">{String(working.length)}</Chip> : null}
        </CardHead>
        <div className="px-4 pb-4 text-sm">
          {!clock ? (
            error ? (
              <ProblemNotice error={error} onRetry={onRetry} />
            ) : (
              <p role="status" className="text-mut">
                Loading…
              </p>
            )
          ) : working.length === 0 ? (
            <p className="text-mut">Nobody is clocked in.</p>
          ) : (
            <ul className="divide-line divide-y">
              {working.map((entry) => {
                const now = (entry.breaks ?? []).find(
                  ({ endedAt }) => !endedAt,
                );
                return (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-x-3 py-1"
                  >
                    <LinkButton onClick={() => onOpen(entry.id ?? "")}>
                      {entry.name}
                    </LinkButton>
                    <span className="flex flex-wrap items-center gap-2">
                      {now ? (
                        <Chip tone="warn">
                          {`${now.paid ? "Paid" : "Unpaid"} break since ${timeOn(now.startedAt, today, zone)}`}
                        </Chip>
                      ) : null}
                      <span className="text-ink2">
                        since {timeOn(entry.clockedInAt, today, zone)}
                      </span>
                      <b className="tabular-nums">
                        {hoursText(entry.workedMinutes)}
                      </b>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>
      <Card aria-labelledby="needs-look">
        <CardHead
          id="needs-look"
          title="Needs a look"
          sub="A missing time is shown, never guessed."
        >
          {look.length > 0 ? (
            <Chip tone="warn">{String(look.length)}</Chip>
          ) : null}
        </CardHead>
        <div className="px-4 pb-4 text-sm">
          {look.length === 0 ? (
            <p className="text-mut">{clock ? "Nothing to fix." : "Loading…"}</p>
          ) : (
            <ul className="divide-line max-h-72 divide-y overflow-y-auto">
              {look.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-x-3 py-1"
                >
                  <span>
                    <b>{entry.name}</b>, {dayText(entry.date)}
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <Problems entry={entry} />
                    <LinkButton onClick={() => onOpen(entry.id ?? "")}>
                      Fix
                      <span className="sr-only">
                        {" "}
                        {entry.name}, {dayText(entry.date)}
                      </span>
                    </LinkButton>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}

/** What somebody said they got, or that they said nothing. */
const tipsText = (amount: string | undefined, currency: string) =>
  amount === undefined ? (
    <span className="text-mut">Not said</span>
  ) : (
    formatMoney({ amount, currency })
  );

const Problems = ({ entry }: { entry: TimeEntryResponse }) =>
  (entry.problems ?? []).map((problem) => (
    <Chip key={problem} tone="warn">
      {problemTags[problem]}
    </Chip>
  ));

/** Everything a file is made from, besides what somebody chooses for it. */
type FileOf = {
  locationId: string;
  params: ExportTimeSheetParams;
  period: string;
  rules: TimeClockSettings | undefined;
  places: number;
  seesPay: boolean;
};

/** Each person's hours on the days shown, and the files for payroll. */
function Hours({
  data,
  withBreaks,
  tipsIn,
  loading,
  onPerson,
  cut,
  file,
}: {
  data: TimeSheetResponse | undefined;
  withBreaks: boolean;
  /** The currency of cash tips, where the till asks for them. */
  tipsIn: string | undefined;
  loading: boolean;
  onPerson: (userId: string) => void;
  /** What to know of overtime where the days cut a week. */
  cut: string | undefined;
  file: FileOf | undefined;
}) {
  const [busy, setBusy] = useState<ExportTimeSheetRows>();
  const [problem, setProblem] = useState<string>();
  const [choosing, setChoosing] = useState(false);
  const weeks = data?.weeks ?? [];
  const people = data?.people?.filter(({ weeks: own = [] }) =>
    own.some(({ entries = [] }) =>
      entries.some(({ state }) => state !== "REMOVED"),
    ),
  );
  const overtime = data?.overtimeAfterHours !== undefined;

  async function save(rows: ExportTimeSheetRows) {
    if (!file) return;
    setBusy(rows);
    setProblem(undefined);
    try {
      await saveTimeSheet(file.locationId, { ...file.params, rows });
    } catch (error) {
      setProblem(problemText(error));
    } finally {
      setBusy(undefined);
    }
  }

  const columns: Column<PersonHours>[] = [
    {
      id: "name",
      header: "Employee",
      cell: (person) => (
        <LinkButton onClick={() => onPerson(person.userId ?? "")}>
          {person.name}
          <span className="sr-only">: show only their shifts</span>
        </LinkButton>
      ),
    },
    // A few weeks have a column each, as overtime is counted by week.
    ...(weeks.length > 1 && weeks.length <= MOST_WEEK_COLUMNS
      ? weeks.map(
          (week, index): Column<PersonHours> => ({
            id: week,
            header: `From ${shortDay(data?.from && data.from > week ? data.from : week)}`,
            numeric: true,
            cell: ({ weeks: own = [] }) => hoursText(own[index]?.workedMinutes),
          }),
        )
      : []),
    ...(overtime
      ? [
          {
            id: "regular",
            header: "Regular",
            numeric: true,
            cell: (person: PersonHours) => hoursText(totalsOf(person).regular),
          },
          {
            id: "overtime",
            header: "Overtime",
            numeric: true,
            cell: (person: PersonHours) => hoursText(totalsOf(person).overtime),
          },
        ]
      : []),
    {
      id: "total",
      header: "Total",
      numeric: true,
      cell: (person) => <b>{hoursText(totalsOf(person).worked)}</b>,
    },
    ...(withBreaks
      ? [
          {
            id: "breaks",
            header: "Unpaid breaks",
            numeric: true,
            cell: (person: PersonHours) =>
              hoursText(totalsOf(person).unpaidBreaks),
          },
        ]
      : []),
    ...(tipsIn
      ? [
          {
            id: "tips",
            header: "Cash tips",
            numeric: true,
            cell: (person: PersonHours) =>
              tipsText(totalsOf(person).cashTips, tipsIn),
          },
        ]
      : []),
    {
      id: "open",
      header: "Not counted",
      cell: (person) => {
        const { notCounted } = totalsOf(person);
        return notCounted > 0 ? (
          <Chip tone="warn">
            {`${notCounted} ${notCounted === 1 ? "shift" : "shifts"}`}
          </Chip>
        ) : (
          <span className="text-mut">None</span>
        );
      },
    },
  ];

  return (
    <Card aria-labelledby="hours-title">
      <CardHead
        id="hours-title"
        title="Hours by person"
        sub={`${withBreaks ? "Without unpaid breaks. " : ""}A shift that still goes on, or misses a time, is not counted yet.`}
      />
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
        {(["WEEKS", "SHIFTS"] as const).map((rows) => (
          <Button
            key={rows}
            small
            busy={busy === rows}
            disabled={!people || people.length === 0}
            onClick={() => void save(rows)}
          >
            {busy === rows ? null : (
              <DownloadIcon aria-hidden="true" className="size-4" />
            )}
            {rows === "WEEKS" ? "Hours for payroll (CSV)" : "Every shift (CSV)"}
          </Button>
        ))}
        <Button
          small
          disabled={!file || !people || people.length === 0}
          onClick={() => setChoosing(true)}
        >
          Choose what goes in…
        </Button>
      </div>
      {cut ? <p className="text-ink2 px-4 pb-3 text-sm">{cut}</p> : null}
      {choosing && file ? (
        <FileDialog
          {...file}
          people={people ?? []}
          onClose={() => setChoosing(false)}
        />
      ) : null}
      {problem ? (
        <div className="px-4 pb-3">
          <Notice title="The file could not be made">
            <p>{problem}</p>
          </Notice>
        </div>
      ) : null}
      <DataTable
        label="Hours by person"
        rowKey={({ userId }) => userId ?? ""}
        rows={people}
        loading={loading}
        columns={columns}
        empty="Nobody clocked in during this time."
      />
    </Card>
  );
}

/** Every shift of the days shown, of one person or of everybody. */
function Shifts({
  data,
  withBreaks,
  tipsIn,
  timeZone,
  loading,
  person,
  onPerson,
  onOpen,
}: {
  data: TimeSheetResponse | undefined;
  withBreaks: boolean;
  tipsIn: string | undefined;
  timeZone: string;
  loading: boolean;
  person: string;
  onPerson: (userId: string) => void;
  onOpen: (entryId: string) => void;
}) {
  const [most, setMost] = useState(SHIFTS_AT_ONCE);
  const people = data?.people ?? [];
  const corrected = new Set(data?.correctedEntryIds);
  const offline = new Set(data?.offlineEntryIds);
  const began = ({ clockedInAt, clockedOutAt }: TimeEntryResponse) =>
    Date.parse(clockedInAt ?? clockedOutAt ?? "");
  const rows =
    data &&
    people
      .filter(({ userId }) => !person || userId === person)
      .flatMap(({ name, weeks = [] }) =>
        weeks.flatMap(({ entries = [] }) =>
          entries.map((entry) => ({ ...entry, name })),
        ),
      )
      .sort((a, b) => began(a) - began(b));
  const columns: Column<TimeEntryResponse>[] = [
    { id: "day", header: "Day", cell: ({ date }) => dayText(date) },
    { id: "person", header: "Employee", title: true, cell: ({ name }) => name },
    {
      id: "in",
      header: "Clocked in",
      cell: ({ clockedInAt, date }) =>
        timeOn(clockedInAt, date, timeZone) || "Missing",
    },
    {
      id: "out",
      header: "Clocked out",
      cell: ({ clockedOutAt, date, state }) =>
        timeOn(clockedOutAt, date, timeZone) ||
        (state === "WORKING" ? "Still at work" : "Missing"),
    },
    ...(withBreaks
      ? [
          {
            id: "breaks",
            header: "Breaks",
            cell: ({ breaks = [], date }: TimeEntryResponse) =>
              breaks.length === 0
                ? "None"
                : breaks.map(({ paid, startedAt, endedAt }) => (
                    <span key={startedAt} className="block whitespace-nowrap">
                      {`${timeOn(startedAt, date, timeZone)} to ${timeOn(endedAt, date, timeZone) || "now"}, ${paid ? "paid" : "unpaid"}`}
                    </span>
                  )),
          },
        ]
      : []),
    {
      id: "hours",
      header: "Hours",
      numeric: true,
      cell: ({ workedMinutes, state }) =>
        state === "FINISHED" || state === "WORKING"
          ? hoursText(workedMinutes)
          : "Not counted",
    },
    ...(tipsIn
      ? [
          {
            id: "tips",
            header: "Cash tips",
            numeric: true,
            cell: ({ cashTips }: TimeEntryResponse) =>
              tipsText(cashTips, tipsIn),
          },
        ]
      : []),
    {
      id: "state",
      header: "Notes",
      cell: (entry) => (
        <span className="flex flex-wrap gap-1">
          <Problems entry={entry} />
          {entry.state === "REMOVED" ? <Chip tone="ink">Removed</Chip> : null}
          {corrected.has(entry.id ?? "") && entry.state !== "REMOVED" ? (
            <Chip tone="info">Corrected</Chip>
          ) : null}
          {offline.has(entry.id ?? "") ? <Chip>Sent later</Chip> : null}
        </span>
      ),
    },
    {
      id: "open",
      header: "Open",
      hiddenHeader: true,
      cell: ({ id, name, date }) => (
        <LinkButton onClick={() => onOpen(id ?? "")}>
          Open
          <span className="sr-only">
            {" "}
            {name}, {dayText(date)}
          </span>
        </LinkButton>
      ),
    },
  ];
  return (
    <Card aria-labelledby="shifts-title">
      <CardHead id="shifts-title" title="Shifts" />
      <div className="px-4 pb-3">
        <FilterSelect
          aria-label="Whose shifts"
          value={people.some(({ userId }) => userId === person) ? person : ""}
          onChange={(event) => onPerson(event.target.value)}
        >
          <option value="">Everybody</option>
          {people.map(({ userId, name }) => (
            <option key={userId} value={userId}>
              {name}
            </option>
          ))}
        </FilterSelect>
      </div>
      <DataTable
        label="Shifts"
        rowKey={({ id }) => id ?? ""}
        rows={rows?.slice(0, most)}
        loading={loading}
        columns={columns}
        rowClassName={({ state }) =>
          state === "REMOVED" ? "text-mut" : undefined
        }
        empty="No shifts in this time."
      />
      {rows && rows.length > most ? (
        <div className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <p>{`The first ${most} of ${rows.length} shifts.`}</p>
          <Button small onClick={() => setMost(most + SHIFTS_AT_ONCE)}>
            Show more
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

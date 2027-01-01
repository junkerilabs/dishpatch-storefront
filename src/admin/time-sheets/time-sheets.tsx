"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  PlusIcon,
} from "lucide-react";
import { useState } from "react";
import { useGetAdminLocation } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import {
  exportTimeSheet,
  getGetTimeClockQueryKey,
  getGetTimeSheetQueryKey,
  useGetTimeClock,
  useGetTimeClockSettings,
  useGetTimeSheet,
} from "@/api/generated/endpoints/time-sheet-controller/time-sheet-controller";
import type {
  ExportTimeSheetRows,
  PersonHours,
  TimeClockResponse,
  TimeEntryResponse,
  TimeSheetResponse,
} from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Button, IconButton, LinkButton } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { type Column, DataTable } from "@/components/admin/data-table";
import { FilterSelect } from "@/components/admin/filters";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Segmented } from "@/components/admin/segmented";
import { formatMoney } from "@/lib/money";
import { useScreenLocation } from "../locations";
import { atLeast } from "../permissions";
import { problemText } from "../problems";
import { clockIn } from "../promos/promo-rules";
import { useListParams } from "../use-list-params";
import { ClockSettings } from "./clock-settings";
import { type Asked, ShiftDialog } from "./shift-dialog";
import {
  addDays,
  dayText,
  hoursText,
  problemTags,
  timeOn,
  timeText,
  totalsOf,
  weeksText,
} from "./time-rules";

/** Who is on the clock changes while a manager looks at it. */
const NOW_AGAIN_MS = 30_000;

/**
 * Who worked when: who is on the clock now, each person's hours by week, and
 * every shift behind them. All sums are the backend's.
 */
export function TimeSheets() {
  const { params, go } = useListParams({
    filters: ["week", "weeks", "person"],
  });
  const { locationId, location, timeZone, ready } = useScreenLocation();
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const owner = atLeast(profile, "OWNER");
  const queries = useQueryClient();
  const [asked, setAsked] = useState<Asked>();
  const [note, setNote] = useState<string>();

  const two = params.filters.weeks === "2";
  const filter = {
    ...(params.filters.week ? { from: params.filters.week } : {}),
    weeks: two ? 2 : 1,
  };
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
  const weeks = data?.weeks ?? [];
  const first = weeks[0];
  const end = weeks.length > 0 ? addDays(weeks.at(-1) ?? "", 6) : "";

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
  };
  const moveTo = (week: string) => {
    setNote(undefined);
    go({ filters: { week } });
  };
  const step = two ? 14 : 7;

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
        sub={[weeksText(weeks), location?.name].filter(Boolean).join(" · ")}
      >
        <Segmented
          label="How many weeks"
          value={two ? "2" : "1"}
          options={[
            { value: "1", label: "1 week" },
            { value: "2", label: "2 weeks" },
          ]}
          onChange={(value) =>
            go({ filters: { weeks: value === "2" ? "2" : "" } })
          }
        />
        <div className="flex items-center gap-1">
          <IconButton
            label={two ? "Two weeks before" : "The week before"}
            disabled={!first}
            onClick={() => moveTo(addDays(first ?? today, -step))}
          >
            <ChevronLeftIcon aria-hidden="true" />
          </IconButton>
          <Button disabled={!params.filters.week} onClick={() => moveTo("")}>
            This week
          </Button>
          <IconButton
            label={two ? "Two weeks after" : "The week after"}
            disabled={!end || end >= today}
            onClick={() => moveTo(addDays(first ?? today, step))}
          >
            <ChevronRightIcon aria-hidden="true" />
          </IconButton>
        </div>
        <Button variant="dark" onClick={() => setAsked({ add: true })}>
          <PlusIcon aria-hidden="true" className="size-4" />
          Add a shift
        </Button>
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
            download={
              locationId
                ? (rows) => exportTimeSheet(locationId, { ...filter, rows })
                : undefined
            }
          />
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

/** Each person's hours in the weeks shown, and the files for payroll. */
function Hours({
  data,
  withBreaks,
  tipsIn,
  loading,
  onPerson,
  download,
}: {
  data: TimeSheetResponse | undefined;
  withBreaks: boolean;
  /** The currency of cash tips, where the till asks for them. */
  tipsIn: string | undefined;
  loading: boolean;
  onPerson: (userId: string) => void;
  download:
    | ((
        rows: ExportTimeSheetRows,
      ) => Promise<Awaited<ReturnType<typeof exportTimeSheet>>>)
    | undefined;
}) {
  const [busy, setBusy] = useState<ExportTimeSheetRows>();
  const [problem, setProblem] = useState<string>();
  const weeks = data?.weeks ?? [];
  const people = data?.people?.filter(({ weeks: own = [] }) =>
    own.some(({ entries = [] }) =>
      entries.some(({ state }) => state !== "REMOVED"),
    ),
  );
  const overtime = data?.overtimeAfterHours !== undefined;

  async function save(rows: ExportTimeSheetRows) {
    if (!download) return;
    setBusy(rows);
    setProblem(undefined);
    try {
      const { data: file } = await download(rows);
      const address = URL.createObjectURL(
        // The mark at the start lets a spreadsheet read names as UTF-8.
        new Blob([`\uFEFF${(file as unknown as string) ?? ""}`], {
          type: "text/csv;charset=utf-8",
        }),
      );
      const link = document.createElement("a");
      link.href = address;
      link.download = `${rows === "WEEKS" ? "hours" : "shifts"}-${weeks[0]}-to-${addDays(weeks.at(-1) ?? "", 6)}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(address);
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
    // With two weeks each has its own column, as overtime is counted by week.
    ...(weeks.length > 1
      ? weeks.map(
          (week, index): Column<PersonHours> => ({
            id: week,
            header: `From ${dayText(week).split(", ")[1]}`,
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
      </div>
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

/** Every shift of the weeks shown, of one person or of everybody. */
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
        rows={rows}
        loading={loading}
        columns={columns}
        rowClassName={({ state }) =>
          state === "REMOVED" ? "text-mut" : undefined
        }
        empty="No shifts in this time."
      />
    </Card>
  );
}

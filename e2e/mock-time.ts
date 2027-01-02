// People's hours in the stand-in backend (KAN-495). It follows the backend's
// TimeSheetController: managers and owners read and correct them, never
// without a reason, and only an owner chooses how a week is counted.
import type {
  ShiftTimes,
  TimeClockSettings,
  TimeEntryChange,
  TimeEntryResponse,
} from "../src/api/generated/model";
import type { Call } from "./mock-settings";

const WEEK = "2026-12-21";
const timeZone = "America/New_York";
const MAYA = "00000000-0000-4000-8000-000000009501";
const DEV = "00000000-0000-4000-8000-000000009502";
const names: Record<string, string> = { [MAYA]: "Maya Rai", [DEV]: "Dev Shah" };

type Shift = {
  id: string;
  userId: string;
  date: string;
  times: ShiftTimes;
  removed: boolean;
  working: boolean;
  offline: boolean;
  version: number;
  changes: TimeEntryChange[];
};
let shifts: Shift[] = [];
let settings: TimeClockSettings;
let settingsVersion = 0;

const minutes = (from = "", to = "") =>
  Math.floor(Date.parse(to) / 60_000) - Math.floor(Date.parse(from) / 60_000);
const at = (date: string, time: string) => `${date}T${time}:00Z`;

/** Each browser test starts with the same week. */
export function resetTime() {
  settings = {
    weekStartsOn: "MONDAY",
    overtimeAfterHours: 40,
    paidBreaks: false,
    unpaidBreaks: false,
  };
  settingsVersion = 0;
  const shift = (
    userId: string,
    day: number,
    from: string,
    to: string | undefined,
    more: Partial<Shift> = {},
  ): Shift => {
    const date = `2026-12-${day}`;
    return {
      id: `00000000-0000-4000-8000-00000${userId.slice(-4)}${day}1`,
      userId,
      date,
      times: {
        clockedInAt: at(date, from),
        ...(to
          ? { clockedOutAt: at(to < from ? `2026-12-${day + 1}` : date, to) }
          : {}),
        breaks: [],
      },
      removed: false,
      working: false,
      offline: false,
      version: 0,
      changes: [],
      ...more,
    };
  };
  shifts = [
    ...[21, 23, 24, 25].map((day) => shift(MAYA, day, "14:00", "23:45")),
    shift(MAYA, 22, "14:00", "22:00", { offline: true }),
    shift(DEV, 21, "21:00", "06:15"),
    shift(DEV, 23, "21:00", undefined),
    shift(DEV, 26, "15:00", undefined, { working: true }),
  ];
}
resetTime();

function responseOf(shift: Shift): TimeEntryResponse {
  const { clockedInAt, clockedOutAt, breaks = [] } = shift.times;
  const state = shift.removed
    ? "REMOVED"
    : clockedOutAt
      ? "FINISHED"
      : shift.working
        ? "WORKING"
        : "NO_CLOCK_OUT";
  const unpaid = breaks
    .filter(({ paid }) => !paid)
    .reduce(
      (sum, { startedAt, endedAt }) => sum + minutes(startedAt, endedAt),
      0,
    );
  return {
    id: shift.id,
    userId: shift.userId,
    name: names[shift.userId],
    date: shift.date,
    clockedInAt,
    clockedOutAt,
    breaks,
    workedMinutes:
      state === "FINISHED"
        ? minutes(clockedInAt, clockedOutAt) - unpaid
        : state === "WORKING"
          ? 95
          : 0,
    state,
    problems: state === "NO_CLOCK_OUT" ? ["NO_CLOCK_OUT"] : [],
  };
}

const DAY = 24 * 60 * 60_000;
const plus = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);

/** Any days from the first to the last one, or whole weeks without a last. */
export function sheetOf(search: URLSearchParams) {
  const asked = search.get("from") ?? WEEK;
  const last =
    search.get("to") ?? plus(asked, Number(search.get("weeks") ?? 1) * 7 - 1);
  const monday = plus(
    asked,
    -((new Date(`${asked}T00:00:00Z`).getUTCDay() + 6) % 7),
  );
  const weeks: string[] = [];
  for (let week = monday; week <= last; week = plus(week, 7)) weeks.push(week);
  const shown = shifts.filter(({ date }) => date >= asked && date <= last);
  const limit = (settings.overtimeAfterHours ?? 1000) * 60;
  return {
    timeZone,
    overtimeAfterHours: settings.overtimeAfterHours,
    from: asked,
    to: last,
    weeks,
    people: [DEV, MAYA].flatMap((userId) => {
      const own = shown
        .filter((shift) => shift.userId === userId)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(responseOf);
      if (own.length === 0) return [];
      const finished = own.filter(({ state }) => state === "FINISHED");
      const worked = finished.reduce(
        (sum, { workedMinutes = 0 }) => sum + workedMinutes,
        0,
      );
      return {
        userId,
        name: names[userId],
        weeks: weeks.map((week) =>
          week === WEEK
            ? {
                from: week,
                workedMinutes: worked,
                overtimeMinutes: Math.max(0, worked - limit),
                paidBreakMinutes: 0,
                unpaidBreakMinutes: 0,
                notCounted: own.filter(
                  ({ state }) =>
                    state === "WORKING" || state === "NO_CLOCK_OUT",
                ).length,
                entries: own,
              }
            : {
                from: week,
                workedMinutes: 0,
                overtimeMinutes: 0,
                paidBreakMinutes: 0,
                unpaidBreakMinutes: 0,
                notCounted: 0,
                entries: [],
              },
        ),
      };
    }),
    team: [DEV, MAYA].map((userId) => ({ userId, name: names[userId] })),
    correctedEntryIds: shown
      .filter(({ changes }) => changes.length > 0)
      .map(({ id }) => id),
    offlineEntryIds: shown.filter(({ offline }) => offline).map(({ id }) => id),
  };
}

const detail = (shift: Shift) => ({
  entry: responseOf(shift),
  timeZone,
  punches: [
    {
      kind: "CLOCK_IN",
      at: shift.times.clockedInAt,
      receivedAt: shift.times.clockedInAt,
      offline: shift.offline,
      matched: true,
    },
  ],
  changes: shift.changes,
});

/** Answers a call about hours. False when the call is not one of these. */
export function timeRoutes({
  route,
  role,
  search,
  header,
  body,
  send,
  refuse,
}: Call): boolean {
  const ofLocation =
    /^(GET|PUT|POST) \/admin\/locations\/[^/]+\/(time-clock|time-sheet|time-sheet\/export|time-clock-settings|time-entries)$/.exec(
      route,
    );
  const ofEntry =
    /^(GET|PUT|POST) \/admin\/time-entries\/([^/]+)(\/removal)?$/.exec(route);
  if (!ofLocation && !ofEntry) return false;
  if (role === "STAFF") {
    refuse(403, "FORBIDDEN");
    return true;
  }
  const sent = body ? JSON.parse(body) : {};
  const note = (
    shift: Shift,
    kind: TimeEntryChange["kind"],
    before: ShiftTimes | undefined,
    after: ShiftTimes | undefined,
  ) =>
    shift.changes.push({
      kind,
      byName: "Asha Gurung",
      at: "2026-12-27T15:00:00Z",
      reason: sent.reason,
      before,
      after,
    });

  if (ofEntry) {
    const [, method, id, removal] = ofEntry;
    const shift = shifts.find((each) => each.id === id);
    if (!shift) {
      refuse(404, "NOT_FOUND");
      return true;
    }
    if (method !== "GET") {
      if (header("if-match") !== `"${shift.version}"`) {
        refuse(412, "PRECONDITION_FAILED");
        return true;
      }
      shift.version += 1;
      const before = shift.times;
      if (removal) shift.removed = true;
      else shift.times = sent.times;
      note(
        shift,
        removal ? "REMOVED" : "CHANGED",
        before,
        removal ? undefined : sent.times,
      );
    }
    send(200, detail(shift), { ETag: `"${shift.version}"` });
    return true;
  }

  const [, method, what] = ofLocation ?? [];
  if (what === "time-clock")
    send(200, {
      timeZone,
      at: "2026-12-26T16:35:00Z",
      working: shifts.filter(({ working }) => working).map(responseOf),
      needsLook: shifts
        .map(responseOf)
        .filter(({ problems = [] }) => problems.length > 0),
    });
  else if (what === "time-sheet") send(200, sheetOf(search));
  else if (what === "time-sheet/export")
    send(
      200,
      { Employee: search.get("rows") },
      {
        "Content-Disposition": `attachment; filename="${search.get("rows") === "SHIFTS" ? "shifts" : "hours"}-${sheetOf(search).from}-to-${sheetOf(search).to}.${search.get("format") === "XLSX" ? "xlsx" : "csv"}"`,
      },
    );
  else if (what === "time-clock-settings") {
    if (method === "PUT" && role !== "OWNER") {
      refuse(403, "FORBIDDEN");
      return true;
    }
    if (method === "PUT") {
      if (header("if-match") !== `"${settingsVersion}"`) {
        refuse(412, "PRECONDITION_FAILED");
        return true;
      }
      settingsVersion += 1;
      settings = sent;
    }
    send(200, settings, { ETag: `"${settingsVersion}"` });
  } else {
    const shift: Shift = {
      id: `00000000-0000-4000-8000-${`${990000 + shifts.length}`.padStart(12, "0")}`,
      userId: sent.userId,
      date: sent.times.clockedInAt.slice(0, 10),
      times: sent.times,
      removed: false,
      working: false,
      offline: false,
      version: 0,
      changes: [],
    };
    note(shift, "ADDED", undefined, sent.times);
    shifts.push(shift);
    send(201, detail(shift), { ETag: '"0"' });
  }
  return true;
}

import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  TimeClockSettings,
  TimeEntryDetailResponse,
  TimeEntryResponse,
  TimeSheetResponse,
} from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { TimeSheets } from "./time-sheets";

const address = { search: "" };
const push = vi.fn((href: string) => {
  address.search = href.split("?")[1] ?? "";
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/time-sheets",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace: vi.fn() }),
}));
const session = {
  status: "signedIn",
  profile: { id: "boss", roles: ["OWNER"] } as {
    id: string;
    roles: string[];
    managedLocationIds?: string[];
    seesPay?: boolean;
  },
};
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => session,
}));

const NEW_YORK = "America/New_York";
const done: TimeEntryResponse = {
  id: "done",
  userId: "maya",
  name: "Maya R.",
  date: "2026-12-29",
  state: "FINISHED",
  clockedInAt: "2026-12-29T23:00:20Z",
  clockedOutAt: "2026-12-30T07:15:00Z",
  workedMinutes: 465,
  breaks: [
    {
      paid: false,
      startedAt: "2026-12-30T02:00:00Z",
      endedAt: "2026-12-30T02:30:00Z",
    },
  ],
  problems: [],
};
const forgotten: TimeEntryResponse = {
  id: "forgotten",
  userId: "maya",
  name: "Maya R.",
  date: "2026-12-28",
  state: "NO_CLOCK_OUT",
  clockedInAt: "2026-12-28T14:00:20Z",
  workedMinutes: 0,
  breaks: [],
  problems: ["NO_CLOCK_OUT"],
};
const working: TimeEntryResponse = {
  id: "working",
  userId: "dev",
  name: "Dev K.",
  date: "2026-12-30",
  state: "WORKING",
  clockedInAt: "2026-12-30T14:00:00Z",
  workedMinutes: 125,
  breaks: [{ paid: true, startedAt: "2026-12-30T16:00:00Z" }],
  problems: [],
};

let sheet: TimeSheetResponse;
let detail: TimeEntryDetailResponse;
let settings: TimeClockSettings;
let asked: URL[];
let sent: { path: string; version: string | null; body: unknown }[];
let refusal: { status: number; code: string } | undefined;
let places: { id: string; name: string; timeZone: string }[];

beforeEach(() => {
  address.search = "";
  push.mockClear();
  session.profile = { id: "boss", roles: ["OWNER"] };
  asked = [];
  sent = [];
  refusal = undefined;
  places = [{ id: "maple", name: "Maple Avenue", timeZone: NEW_YORK }];
  sheet = {
    timeZone: NEW_YORK,
    overtimeAfterHours: 40,
    from: "2026-12-28",
    to: "2027-01-03",
    weeks: ["2026-12-28"],
    people: [
      {
        userId: "dev",
        name: "Dev K.",
        weeks: [
          {
            from: "2026-12-28",
            workedMinutes: 2520,
            overtimeMinutes: 120,
            notCounted: 1,
            entries: [working],
          },
        ],
      },
      {
        userId: "maya",
        name: "Maya R.",
        weeks: [
          {
            from: "2026-12-28",
            workedMinutes: 465,
            overtimeMinutes: 0,
            unpaidBreakMinutes: 30,
            notCounted: 1,
            entries: [forgotten, done],
          },
        ],
      },
    ],
    team: [
      { userId: "boss", name: "Boss" },
      { userId: "maya", name: "Maya R." },
    ],
    correctedEntryIds: ["done"],
    offlineEntryIds: ["forgotten"],
  };
  detail = {
    entry: forgotten,
    timeZone: NEW_YORK,
    punches: [
      {
        kind: "CLOCK_IN",
        at: forgotten.clockedInAt,
        receivedAt: "2026-12-28T15:10:00Z",
        offline: true,
        matched: true,
      },
    ],
    changes: [],
  };
  settings = {
    weekStartsOn: "MONDAY",
    overtimeAfterHours: 40,
    paidBreaks: false,
    unpaidBreaks: false,
  };
  const keep = async (request: Request, answer: object, status = 200) => {
    sent.push({
      path: `${request.method} ${new URL(request.url).pathname.replace("/api/v1/admin", "")}`,
      version: request.headers.get("If-Match"),
      body: await request.json(),
    });
    return refusal
      ? HttpResponse.json(
          { code: refusal.code, status: refusal.status, title: "No" },
          {
            status: refusal.status,
            headers: { "Content-Type": "application/problem+json" },
          },
        )
      : HttpResponse.json(answer, { status });
  };
  const at = "*/api/v1/admin/locations/maple";
  const entry = "*/api/v1/admin/time-entries/:id";
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: places,
      }),
    ),
    http.get(at, () => HttpResponse.json({ id: "maple", currency: "USD" })),
    http.get(`${at}/time-sheet`, ({ request }) => {
      asked.push(new URL(request.url));
      return HttpResponse.json(sheet);
    }),
    http.get(`${at}/time-sheet/export`, ({ request }) => {
      asked.push(new URL(request.url));
      const { searchParams: query } = new URL(request.url);
      const excel = query.get("format") === "XLSX";
      const name = query.get("rows") === "SHIFTS" ? "shifts" : "hours";
      return new HttpResponse("Employee\r\n", {
        headers: {
          "Content-Type": excel
            ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            : "text/csv",
          "Content-Disposition": `attachment; filename="${name}-2026-12-28-to-2027-01-03.${excel ? "xlsx" : "csv"}"`,
        },
      });
    }),
    http.get(`${at}/time-clock`, () =>
      HttpResponse.json({
        timeZone: NEW_YORK,
        at: "2026-12-30T16:05:00Z",
        working: [working],
        needsLook: [forgotten],
      }),
    ),
    http.get(`${at}/time-clock-settings`, () =>
      HttpResponse.json(settings, { headers: { ETag: '"0"' } }),
    ),
    http.put(`${at}/time-clock-settings`, ({ request }) =>
      keep(request, settings),
    ),
    http.post(`${at}/time-entries`, ({ request }) =>
      keep(request, detail, 201),
    ),
    http.get(entry, () =>
      HttpResponse.json(detail, { headers: { ETag: '"3"' } }),
    ),
    http.put(entry, ({ request }) => keep(request, detail)),
    http.post(`${entry}/removal`, ({ request }) => keep(request, detail)),
  );
});

const show = () =>
  render(
    <Providers>
      <TimeSheets />
    </Providers>,
  );
const table = async (name: string) => {
  const found = await screen.findByRole("table", { name });
  await within(found).findAllByRole("button");
  return found;
};
const fix = async () => {
  await userEvent.click(await screen.findByRole("button", { name: /^Fix/ }));
  await screen.findByLabelText("Clocked in");
  return screen.getByRole("dialog");
};

describe("the time sheet", () => {
  it("shows who is on, what needs a look and each person's hours", async () => {
    show();
    const hours = await table("Hours by person");
    expect(screen.getByText("Dec 28 to Jan 3 · Maple Avenue")).toBeVisible();
    expect(asked[0].searchParams.get("weeks")).toBe("1");
    expect(asked[0].searchParams.get("from")).toBeNull();
    const row = within(hours).getByRole("row", { name: /^Dev/ });
    expect(row).toHaveTextContent(/40 h 00 min.*2 h 00 min.*42 h 00 min/);
    expect(row).toHaveTextContent("1 shift");
    const now = screen.getByRole("region", { name: "On the clock now" });
    expect(now).toHaveTextContent("Paid break since 11:00 AM");
    expect(now).toHaveTextContent("2 h 05 min");
    const look = screen.getByRole("region", { name: "Needs a look" });
    expect(look).toHaveTextContent("Maya R., Mon, Dec 28");
    expect(look).toHaveTextContent("No clock-out");
  });

  it("names a time past midnight, what is missing and what was corrected", async () => {
    show();
    const shifts = await table("Shifts");
    const late = within(shifts).getByRole("row", { name: /^Tue, Dec 29/ });
    expect(late).toHaveTextContent("2:15 AM, Wed, Dec 30");
    expect(late).toHaveTextContent("Corrected");
    const open = within(shifts).getByRole("row", { name: /^Mon, Dec 28/ });
    expect(open).toHaveTextContent(/Missing.*Not counted/);
    expect(open).toHaveTextContent("Sent later");
  });

  it("has breaks only where the restaurant has them", async () => {
    show();
    const without = await table("Shifts");
    expect(
      within(without).queryByRole("columnheader", { name: "Breaks" }),
    ).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Add a shift" }));
    expect(screen.queryByRole("button", { name: "Add a break" })).toBeNull();
    cleanup();

    settings = { ...settings, unpaidBreaks: true };
    show();
    const shifts = await table("Shifts");
    expect(
      await within(shifts).findByRole("columnheader", { name: "Breaks" }),
    ).toBeVisible();
    expect(
      within(shifts).getByRole("row", { name: /^Tue, Dec 29/ }),
    ).toHaveTextContent("9:00 PM to 9:30 PM, unpaid");
    expect(
      screen.getByRole("columnheader", { name: "Unpaid breaks" }),
    ).toBeVisible();
  });

  it("has the cash tips, unless the owner doesn't ask for them", async () => {
    const [dev] = sheet.people ?? [];
    for (const [index, entry] of (dev?.weeks?.[0]?.entries ?? []).entries())
      if (index === 0) entry.cashTips = "24.50";
    show();
    const hours = await table("Hours by person");
    expect(
      await within(hours).findByRole("columnheader", { name: "Cash tips" }),
    ).toBeVisible();
    expect(within(hours).getByRole("row", { name: /^Dev/ })).toHaveTextContent(
      "$24.50",
    );
    expect(within(await table("Shifts")).getByText("$24.50")).toBeVisible();
    cleanup();

    settings = { ...settings, asksCashTips: false };
    show();
    await table("Shifts");
    await screen.findByText("Not asked for");
    expect(
      screen.queryByRole("columnheader", { name: "Cash tips" }),
    ).toBeNull();
  });

  it("puts the cash tips of a shift right", async () => {
    detail = {
      ...detail,
      entry: {
        ...detail.entry,
        clockedOutAt: "2026-12-28T22:00:00Z",
        state: "FINISHED",
        cashTips: "24.50",
      },
    };
    show();
    await fix();
    const tips = await screen.findByLabelText("Cash tips");
    expect(tips).toHaveValue("24.50");
    await userEvent.type(screen.getByLabelText("Why?"), "Typed it wrong");
    await userEvent.clear(tips);
    await userEvent.click(
      screen.getByRole("button", { name: "Save the times" }),
    );
    expect(screen.getByText("Enter 0 for none.")).toBeVisible();
    await userEvent.type(tips, "42.5");
    await userEvent.click(
      screen.getByRole("button", { name: "Save the times" }),
    );
    expect(await screen.findByText("The times were corrected.")).toBeVisible();
    expect(sent[0]?.body).toMatchObject({ times: { cashTips: "42.5" } });
  });

  it("has no overtime where the owner turned it off", async () => {
    sheet.overtimeAfterHours = undefined;
    show();
    const hours = await table("Hours by person");
    expect(
      within(hours).queryByRole("columnheader", { name: "Overtime" }),
    ).toBeNull();
  });

  it("goes to other dates, which the address keeps, and to one person", async () => {
    address.search = "week=2026-12-28&weeks=1";
    show();
    await table("Shifts");
    await userEvent.click(
      screen.getByRole("button", { name: "Earlier dates" }),
    );
    expect(push).toHaveBeenLastCalledWith(
      "/admin/time-sheets?from=2026-12-21&to=2026-12-27",
    );
    await userEvent.selectOptions(screen.getByLabelText("Dates"), [
      "Custom dates",
    ]);
    const last = screen.getByLabelText("Last day");
    await userEvent.clear(last);
    await userEvent.type(last, "2026-12-01");
    await userEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The last day is before the first day.",
    );
    await userEvent.clear(last);
    await userEvent.type(last, "2026-12-30");
    await userEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(push).toHaveBeenLastCalledWith(
      "/admin/time-sheets?from=2026-12-28&to=2026-12-30",
    );
    await userEvent.selectOptions(screen.getByLabelText("Whose shifts"), [
      "maya",
    ]);
    expect(push.mock.lastCall?.[0]).toContain("person=maya");
  });

  it("says how overtime goes where the dates cut a week", async () => {
    address.search = "from=2026-12-16&to=2026-12-31";
    Object.assign(sheet, {
      from: "2026-12-16",
      to: "2026-12-31",
      weeks: ["2026-12-14", "2026-12-21", "2026-12-28"],
    });
    show();
    await table("Hours by person");
    expect(asked[0].searchParams.get("to")).toBe("2026-12-31");
    expect(asked[0].searchParams.get("weeks")).toBeNull();
    expect(
      screen.getByText(/These dates cut the weeks of Dec 14 and Dec 28/),
    ).toBeVisible();
    expect(
      screen.getByRole("columnheader", { name: "From Dec 16" }),
    ).toBeVisible();
  });

  it("shows two weeks side by side and one person's shifts", async () => {
    address.search = "week=2026-12-21&weeks=2&person=maya";
    sheet.from = "2026-12-21";
    sheet.weeks = ["2026-12-21", "2026-12-28"];
    sheet.people = sheet.people?.map((person) => ({
      ...person,
      weeks: [
        { from: "2026-12-21", workedMinutes: 600, entries: [] },
        ...(person.weeks ?? []),
      ],
    }));
    show();
    const hours = await table("Hours by person");
    expect(asked[0].searchParams.get("from")).toBe("2026-12-21");
    expect(asked[0].searchParams.get("weeks")).toBe("2");
    expect(
      within(hours).getByRole("columnheader", { name: "From Dec 21" }),
    ).toBeVisible();
    expect(within(hours).getByRole("row", { name: /^Maya/ })).toHaveTextContent(
      "17 h 45 min",
    );
    expect(
      within(screen.getByRole("table", { name: "Shifts" })).queryByText(
        "Dev K.",
      ),
    ).toBeNull();
  });

  it("saves the files for payroll", async () => {
    const made = vi.fn<(file: Blob) => string>(() => "blob:file");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: made }));
    URL.revokeObjectURL = vi.fn();
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    show();
    await table("Hours by person");
    await userEvent.click(
      screen.getByRole("button", { name: "Hours for payroll (CSV)" }),
    );
    await waitFor(() =>
      expect(names).toEqual(["hours-2026-12-28-to-2027-01-03.csv"]),
    );
    expect(asked.at(-1)?.searchParams.get("rows")).toBe("WEEKS");
    await userEvent.click(
      screen.getByRole("button", { name: "Every shift (CSV)" }),
    );
    await waitFor(() => expect(names).toHaveLength(2));
    expect(asked.at(-1)?.searchParams.get("rows")).toBe("SHIFTS");
  });

  it("makes the file somebody chose, and offers the same the next time", async () => {
    localStorage.clear();
    const made = vi.fn<(file: Blob) => string>(() => "blob:file");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: made }));
    URL.revokeObjectURL = vi.fn();
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    places.push({ id: "oak", name: "Oak Street", timeZone: NEW_YORK });
    address.search = "location=maple";
    show();
    await table("Hours by person");
    const choose = screen.getByRole("button", { name: "Choose what goes in…" });
    await userEvent.click(choose);
    const dialog = await screen.findByRole("dialog");
    const inside = within(dialog);
    expect(inside.getByLabelText("Each person and week")).toBeChecked();
    expect(inside.queryByLabelText("Clocked in")).toBeNull();
    await userEvent.click(inside.getByLabelText("Each shift"));
    expect(inside.getByLabelText("Clocked in")).toBeChecked();
    await userEvent.click(inside.getByLabelText("Cash tips"));
    await userEvent.click(inside.getByLabelText("Employee number"));
    await userEvent.click(inside.getByLabelText("All 2"));
    expect(inside.getByLabelText("Location")).toBeChecked();
    await userEvent.click(inside.getByLabelText("Choose people"));
    await userEvent.click(inside.getByRole("button", { name: "Download" }));
    expect(inside.getByText("Tick at least one person.")).toBeVisible();
    await userEvent.click(inside.getByLabelText("Maya R."));
    await userEvent.click(inside.getByLabelText("Excel"));
    await userEvent.click(inside.getByRole("button", { name: "Download" }));
    await waitFor(() =>
      expect(names).toEqual(["shifts-2026-12-28-to-2027-01-03.xlsx"]),
    );
    const query = asked.at(-1)?.searchParams;
    expect(query?.get("rows")).toBe("SHIFTS");
    expect(query?.get("everyLocation")).toBe("true");
    expect(query?.getAll("userId")).toEqual(["maya"]);
    expect(query?.getAll("columns")).toEqual([
      "EMPLOYEE",
      "EMPLOYEE_NUMBER",
      "LOCATION",
      "CLOCKED_IN",
      "CLOCKED_OUT",
      "TOTAL_HOURS",
      "CORRECTED",
      "NEEDS_A_LOOK",
    ]);

    await userEvent.click(choose);
    const again = within(await screen.findByRole("dialog"));
    expect(again.getByLabelText("Each shift")).toBeChecked();
    expect(again.getByLabelText("Excel")).toBeChecked();
    expect(again.getByLabelText("Cash tips")).not.toBeChecked();
    // Whose hours they were is not kept.
    expect(again.getByLabelText("Everybody")).toBeChecked();
  });
});

describe("a correction", () => {
  it("fills in a forgotten clock-out and a break, with a reason and the version", async () => {
    settings = { ...settings, unpaidBreaks: true };
    show();
    const dialog = await fix();
    expect(dialog).toHaveTextContent(/They never clocked out/);
    expect(dialog).toHaveTextContent(
      /Clocked in, 9:00 AM ?without internet, sent 10:10 AM/,
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save the times" }),
    );
    expect(dialog).toHaveTextContent("Enter when they left.");
    expect(dialog).toHaveTextContent("Say why.");
    expect(sent).toEqual([]);
    await userEvent.type(screen.getByLabelText("Clocked out"), "17:30");
    await userEvent.click(
      await within(dialog).findByRole("button", { name: "Add a break" }),
    );
    await userEvent.type(screen.getByLabelText("Break 1 began"), "12:00");
    await userEvent.type(screen.getByLabelText("Break 1 ended"), "12:30");
    await userEvent.type(screen.getByLabelText("Why?"), "She told me");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save the times" }),
    );
    expect(await screen.findByText("The times were corrected.")).toBeVisible();
    expect(sent).toEqual([
      {
        path: "PUT /time-entries/forgotten",
        version: '"3"',
        body: {
          reason: "She told me",
          times: {
            clockedInAt: forgotten.clockedInAt,
            clockedOutAt: "2026-12-28T22:30:00.000Z",
            breaks: [
              {
                paid: false,
                startedAt: "2026-12-28T17:00:00.000Z",
                endedAt: "2026-12-28T17:30:00.000Z",
              },
            ],
          },
        },
      },
    ]);
  });

  it("says why it was refused, and keeps what was typed", async () => {
    refusal = { status: 409, code: "TIMES_OVERLAP" };
    show();
    const dialog = await fix();
    await userEvent.type(screen.getByLabelText("Clocked out"), "17:30");
    await userEvent.type(screen.getByLabelText("Why?"), "She told me");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save the times" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "They worked another shift at that time.",
    );
    expect(screen.getByLabelText("Clocked out")).toHaveValue("17:30");
  });

  it("removes a shift only with a reason", async () => {
    show();
    const dialog = await fix();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove the shift" }),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove it" }),
    );
    expect(dialog).toHaveTextContent("Say why it is removed.");
    await userEvent.type(
      screen.getByLabelText("Why is it removed?"),
      "Pressed by mistake",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove it" }),
    );
    expect(await screen.findByText("The shift was removed.")).toBeVisible();
    expect(sent).toEqual([
      {
        path: "POST /time-entries/forgotten/removal",
        version: '"3"',
        body: { reason: "Pressed by mistake" },
      },
    ]);
  });

  it("adds a shift that nobody clocked", async () => {
    show();
    await table("Shifts");
    await userEvent.click(screen.getByRole("button", { name: "Add a shift" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.selectOptions(screen.getByLabelText("Who worked"), "maya");
    const day = screen.getByLabelText("Day");
    await userEvent.clear(day);
    await userEvent.type(day, "2026-12-29");
    await userEvent.type(screen.getByLabelText("Clocked in"), "20:00");
    await userEvent.type(screen.getByLabelText("Clocked out"), "01:00");
    expect(dialog).toHaveTextContent("On Wed, Dec 30");
    await userEvent.type(screen.getByLabelText("Why?"), "The till was off");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add the shift" }),
    );
    expect(await screen.findByText("The shift was added.")).toBeVisible();
    expect(sent[0]).toMatchObject({
      path: "POST /locations/maple/time-entries",
      body: {
        userId: "maya",
        times: {
          clockedInAt: "2026-12-30T01:00:00.000Z",
          clockedOutAt: "2026-12-30T06:00:00.000Z",
        },
      },
    });
  });

  it("shows who changed what, and the times before", async () => {
    detail = {
      ...detail,
      entry: { ...done, state: "REMOVED", workedMinutes: 0 },
      changes: [
        {
          kind: "CHANGED",
          byName: "Priya S.",
          at: "2026-12-30T15:00:00Z",
          reason: "Left earlier",
          before: {
            clockedInAt: done.clockedInAt,
            clockedOutAt: "2026-12-30T08:00:00Z",
            breaks: done.breaks ?? [],
          },
          after: { clockedInAt: done.clockedInAt, breaks: [] },
        },
      ],
    };
    show();
    await userEvent.click(await screen.findByRole("button", { name: /^Fix/ }));
    const history = await screen.findByRole("region", { name: "Corrections" });
    expect(history).toHaveTextContent("Corrected by Priya S., 10:00 AM, Wed");
    expect(history).toHaveTextContent("“Left earlier”");
    expect(history).toHaveTextContent(
      "Before: 6:00 PM to 3:00 AM, Wed, Dec 30, unpaid break 9:00 PM to 9:30 PM",
    );
    expect(history).toHaveTextContent("After: 6:00 PM to no clock-out");
    expect(screen.queryByLabelText("Clocked in")).toBeNull();
  });

  it("of a manager's own hours is for somebody else", async () => {
    session.profile = {
      id: "maya",
      roles: ["MANAGER"],
      managedLocationIds: ["maple"],
    };
    show();
    await userEvent.click(await screen.findByRole("button", { name: /^Fix/ }));
    expect(await screen.findByText(/These are your own hours/)).toBeVisible();
    expect(screen.queryByLabelText("Clocked in")).toBeNull();
  });
});

describe("how hours are counted", () => {
  it("is the owner's to change, overtime off included", async () => {
    show();
    const card = await screen.findByRole("region", {
      name: "How hours are counted",
    });
    expect(
      await within(card).findByText("After 40 hours in a week"),
    ).toBeVisible();
    await userEvent.click(within(card).getByRole("button", { name: "Change" }));
    const hours = await screen.findByLabelText(
      "Overtime after this many hours in a week",
    );
    await userEvent.clear(hours);
    await userEvent.type(hours, "200");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Enter whole hours, from 1 to 168.")).toBeVisible();
    await userEvent.click(screen.getByLabelText("Count overtime"));
    await userEvent.selectOptions(
      screen.getByLabelText("Week starts on"),
      "SUNDAY",
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("The settings were saved.")).toBeVisible();
    expect(sent).toEqual([
      {
        path: "PUT /locations/maple/time-clock-settings",
        version: '"0"',
        body: {
          weekStartsOn: "SUNDAY",
          paidBreaks: false,
          unpaidBreaks: false,
        },
      },
    ]);
  });

  it("is a manager's to read", async () => {
    session.profile = {
      id: "priya",
      roles: ["MANAGER"],
      managedLocationIds: ["maple"],
    };
    settings = { ...settings, overtimeAfterHours: undefined };
    show();
    const card = await screen.findByRole("region", {
      name: "How hours are counted",
    });
    expect(await within(card).findByText("Only the owner.")).toBeVisible();
    expect(within(card).getByText("Off")).toBeVisible();
    expect(within(card).queryByRole("button", { name: "Change" })).toBeNull();
  });
});

describe("pay", () => {
  it("has the labor cost beside the sales for whoever sees pay", async () => {
    const cost = (amount: string, without = 0) => ({
      workedMinutes: 480,
      overtimeMinutes: 0,
      withoutRateMinutes: without,
      cost: amount,
    });
    const costs: URL[] = [];
    server.use(
      http.get("*/api/v1/admin/locations/maple/labor-cost", ({ request }) => {
        costs.push(new URL(request.url));
        return HttpResponse.json({
          currency: "USD",
          overtimeAfterHours: 40,
          overtimePaidAs: "1.5",
          total: {
            ...cost("128.00", 480),
            workedMinutes: 960,
            netSales: "512.00",
            share: "0.2500",
          },
          people: [
            { userId: "dev", name: "Dev K.", figures: cost("0.00", 480) },
            { userId: "maya", name: "Maya R.", figures: cost("128.00") },
          ],
          days: [
            { date: "2026-12-28", figures: cost("128.00") },
            {
              date: "2026-12-29",
              figures: { ...cost("0.00"), netSales: "512.00", share: "0.0000" },
            },
          ],
          locations: [],
        });
      }),
    );
    show();
    await table("Hours by person");
    expect(screen.queryByText("Labor cost")).toBeNull();
    expect(costs).toHaveLength(0);
    cleanup();

    session.profile = { id: "boss", roles: ["OWNER"], seesPay: true };
    address.search = "from=2026-12-28&to=2027-01-03";
    show();
    const people = await screen.findByRole("table", {
      name: "Labor cost by person",
    });
    await within(people).findByText("Maya R.");
    expect(costs[0].searchParams.get("to")).toBe("2027-01-03");
    expect(costs[0].searchParams.has("everyLocation")).toBe(false);
    expect(
      within(people).getByRole("row", { name: /^Maya/ }),
    ).toHaveTextContent("$128.00");
    expect(within(people).getByRole("row", { name: /^Dev/ })).toHaveTextContent(
      "No pay set",
    );
    expect(screen.getByText("25.0%")).toBeVisible();
    expect(screen.getByText(/It is not a payroll run/)).toBeVisible();
    expect(screen.getByText("The cost is too low")).toBeVisible();
    expect(screen.getByRole("link", { name: "Dev K." })).toHaveAttribute(
      "href",
      "/admin/settings/team/dev?location=maple",
    );
    expect(screen.queryByRole("button", { name: "By location" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "By day" }));
    expect(
      within(
        screen.getByRole("table", { name: "Labor cost by day" }),
      ).getByRole("row", {
        name: /Dec 28/,
      }),
    ).toHaveTextContent("No sales");

    await userEvent.click(
      screen.getByRole("button", { name: "Choose what goes in…" }),
    );
    const pay = await screen.findByLabelText("Pay (estimate)");
    expect(pay).not.toBeChecked();
  });
});

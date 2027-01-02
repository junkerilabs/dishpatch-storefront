// What people earn in the stand-in backend (KAN-513). As on the backend, only
// an owner knows it, and a manager once an owner allows it.
import type {
  LaborCostFigures,
  LaborCostResponse,
  PayRateResponse,
  TimeSheetResponse,
} from "../src/api/generated/model";
import type { Call } from "./mock-settings";

let rates: Record<string, PayRateResponse[]> = {};
let allowed = new Set<string>();
let made = 0;
const MAYA = "00000000-0000-4000-8000-000000009501";
const SALES = 1860;

const rate = (startsOn: string, hourlyRate: string): PayRateResponse => {
  made += 1;
  return {
    id: `00000000-0000-4000-8000-${`${970_000 + made}`.padStart(12, "0")}`,
    startsOn,
    hourlyRate,
    setByName: "Asha Gurung",
    setAt: "2026-12-20T15:00:00Z",
  };
};

/** Each browser test starts with Maya's pay, and nobody else's. */
export function resetPay() {
  made = 0;
  allowed = new Set();
  rates = { [MAYA]: [rate("2026-06-01", "16.00")] };
}
resetPay();

export const seesPay = (slug: string, role: string) =>
  role === "OWNER" || (role === "MANAGER" && allowed.has(`${slug}-MANAGER`));

const live = (userId: string) =>
  (rates[userId] ?? []).filter(({ endedAt }) => !endedAt);

/** The cost of a time sheet by its hours and the newest rates. */
function laborCostOf(sheet: TimeSheetResponse): LaborCostResponse {
  const figures = (
    worked: number,
    overtime: number,
    hourly: string | undefined,
    sales?: number,
  ): LaborCostFigures => {
    const cost = hourly ? ((worked + overtime / 2) / 60) * Number(hourly) : 0;
    return {
      workedMinutes: worked,
      overtimeMinutes: overtime,
      withoutRateMinutes: hourly ? 0 : worked,
      cost: cost.toFixed(2),
      ...(sales === undefined
        ? {}
        : { netSales: sales.toFixed(2), share: (cost / sales).toFixed(4) }),
    };
  };
  const sum = (key: "workedMinutes" | "overtimeMinutes", userId = "") =>
    (sheet.people ?? [])
      .filter((one) => !userId || one.userId === userId)
      .flatMap(({ weeks = [] }) => weeks)
      .reduce((total, week) => total + (week[key] ?? 0), 0);
  const people = (sheet.people ?? []).map(({ userId = "", name }) => ({
    userId,
    name,
    figures: figures(
      sum("workedMinutes", userId),
      sum("overtimeMinutes", userId),
      live(userId)[0]?.hourlyRate,
    ),
  }));
  const cost = people.reduce((all, one) => all + Number(one.figures.cost), 0);
  const total: LaborCostFigures = {
    workedMinutes: sum("workedMinutes"),
    overtimeMinutes: sum("overtimeMinutes"),
    withoutRateMinutes: people.reduce(
      (all, one) => all + (one.figures.withoutRateMinutes ?? 0),
      0,
    ),
    cost: cost.toFixed(2),
    netSales: SALES.toFixed(2),
    share: (cost / SALES).toFixed(4),
  };
  return {
    from: sheet.from,
    to: sheet.to,
    currency: "USD",
    overtimeAfterHours: sheet.overtimeAfterHours,
    overtimePaidAs: "1.5",
    total,
    days: [
      {
        date: "2026-12-21",
        figures: figures(1140, 0, live(MAYA)[0]?.hourlyRate, 640),
      },
      { date: "2026-12-22", figures: figures(480, 0, "16.00", 1220) },
    ],
    people,
    locations: [
      {
        locationId: "00000000-0000-4000-8000-000000000009",
        name: "Downtown",
        currency: "USD",
        figures: total,
      },
      {
        locationId: "00000000-0000-4000-8000-000000000010",
        name: "Riverside",
        currency: "USD",
        figures: figures(2400, 0, "15.00", 2050),
      },
    ],
  };
}

/** Answers a call about pay. False when the call is not one of these. */
export function payRoutes(
  { route, role, slug, search, body, send, refuse }: Call,
  sheetOf: (search: URLSearchParams) => TimeSheetResponse,
): boolean {
  if (/^GET \/admin\/locations\/[^/]+\/labor-cost$/.test(route)) {
    if (seesPay(slug, role)) send(200, laborCostOf(sheetOf(search)));
    else refuse(403, "PAY_NOT_ALLOWED");
    return true;
  }
  const access = /^PUT \/admin\/users\/([^/]+)\/pay-access$/.exec(route);
  const own =
    /^(GET|POST|DELETE) \/admin\/users\/([^/]+)\/pay-rates(?:\/([^/]+))?$/.exec(
      route,
    );
  if (!access && !own) return false;
  if (access ? role !== "OWNER" : !seesPay(slug, role)) {
    refuse(403, access ? "ACCESS_DENIED" : "PAY_NOT_ALLOWED");
    return true;
  }
  const sent = body ? JSON.parse(body) : {};
  if (access) {
    if (sent.allowed) allowed.add(access[1]);
    else allowed.delete(access[1]);
    send(204);
    return true;
  }
  const [, method, userId, rateId] = own ?? [];
  const mayChange = role === "OWNER" || !/-(MANAGER|OWNER)$/.test(userId);
  const all = rates[userId] ?? [];
  const end = (which: (one: PayRateResponse) => boolean) => {
    for (const one of all)
      if (!one.endedAt && which(one)) {
        one.endedAt = "2026-12-27T15:00:00Z";
        one.endedByName = "Asha Gurung";
      }
  };
  if (method !== "GET" && !mayChange) {
    refuse(403, "PAY_NOT_ALLOWED");
    return true;
  }
  if (method === "POST") {
    end(({ startsOn }) => startsOn === sent.startsOn);
    rates[userId] = [rate(sent.startsOn, sent.hourlyRate), ...all].sort(
      (a, b) => (b.startsOn ?? "").localeCompare(a.startsOn ?? ""),
    );
  }
  if (method === "DELETE") end(({ id }) => id === rateId);
  send(200, {
    mayChange,
    seesPay: /-OWNER$/.test(userId) || allowed.has(userId),
    rates: rates[userId] ?? [],
  });
  return true;
}

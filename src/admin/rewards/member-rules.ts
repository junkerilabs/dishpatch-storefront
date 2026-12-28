import type {
  AdjustmentRequest,
  LedgerLine,
  ListLoyaltyMembersParams,
  MemberDetail,
  MemberResponse,
  Pending,
  TierOverrideRequest,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { problemText } from "../problems";
import { clockIn, momentOf } from "../promos/promo-rules";

// The words and checks of the rewards members: the list, one member's
// standing and history, adding or taking points, and putting a member in a
// tier. Balances and limits are the backend's; this only says them, and
// refuses a form the backend would refuse.

const count = (value: number) => value.toLocaleString("en-US");
export const pointsWords = (value: number | undefined) =>
  `${count(value ?? 0)} ${value === 1 ? "point" : "points"}`;

/** "Dec 24", or "Dec 24, 2025" for another year than this one. */
export function dayWords(
  instant: string | undefined,
  timeZone: string,
  now: Date,
) {
  if (!instant) return "";
  const when = new Date(instant);
  const sameYear =
    clockIn(when, timeZone).date.slice(0, 4) ===
    clockIn(now, timeZone).date.slice(0, 4);
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(when);
}

const monthWords = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    year: "numeric",
  }).format(new Date(instant));

// ───────────────────────── The list ─────────────────────────

/** What the backend sorts by, most useful first. */
export const sortChoices = [
  { value: "balance,desc", label: "Most points first" },
  { value: "lifetimePoints,desc", label: "Most earned in all first" },
  { value: "lastActivityAt,desc", label: "Latest activity first" },
  { value: "name,asc", label: "Name, A to Z" },
  { value: "joinedAt,desc", label: "Newest members first" },
] as const;
export type MemberSort = (typeof sortChoices)[number]["value"];

export type MemberFilter = {
  search: string;
  /** A tier's id, "none" for members without a tier, or "" for every tier. */
  tier: string;
  /** Only members who hold points. */
  withPoints: boolean;
  sort: MemberSort;
};
export const everyMember: MemberFilter = {
  search: "",
  tier: "",
  withPoints: false,
  sort: "balance,desc",
};

/** The filter as the backend's list and export take it. */
export function memberQuery(filter: MemberFilter) {
  const search = filter.search.trim();
  return {
    ...(search ? { search } : {}),
    ...(filter.tier === "none"
      ? { withoutTier: true }
      : filter.tier
        ? { tierId: filter.tier }
        : {}),
    ...(filter.withPoints ? { hasBalance: true } : {}),
    sort: filter.sort,
  } satisfies ListLoyaltyMembersParams;
}

export const NO_NAME = "Guest without a name";

/** "Gold · set by staff", "No tier" */
export function tierWords(
  member: Pick<MemberResponse, "tierName" | "tierOverridden">,
) {
  if (!member.tierName) return "No tier";
  return member.tierOverridden
    ? `${member.tierName} · set by staff`
    : member.tierName;
}

/** "Last active Dec 24", "Left the program Dec 2" */
export function activityWords(
  member: Pick<MemberResponse, "leftAt" | "lastActivityAt" | "joinedAt">,
  timeZone: string,
  now: Date,
) {
  if (member.leftAt)
    return `Left the program ${dayWords(member.leftAt, timeZone, now)}`;
  if (member.lastActivityAt)
    return `Last active ${dayWords(member.lastActivityAt, timeZone, now)}`;
  return member.joinedAt
    ? `Joined ${dayWords(member.joinedAt, timeZone, now)}`
    : "No activity yet";
}

/** What the export holds, said before it is downloaded. */
export const exportHolds =
  "One row per member in this view: name, email, tier, balance, points owed, lifetime points, last activity, expiry, joined and left.";

// ───────────────────────── One member ─────────────────────────

/** "Gold until cleared (set by staff) · joined Mar 2026 · 4 rewards claimed" */
export function standingLine(
  member: MemberDetail,
  timeZone: string,
  now: Date,
) {
  const standing = member.standing;
  const held = member.tierOverride?.inForce ? member.tierOverride : undefined;
  const tier = held
    ? `${held.tierName ?? standing?.tier?.name ?? "A tier"} ${
        held.until
          ? `until ${dayWords(held.until, timeZone, now)}`
          : "until cleared"
      } (set by staff)`
    : (standing?.tier?.name ?? "No tier");
  const claimed = member.rewardsRedeemed ?? 0;
  return [
    tier,
    ...(standing?.joinedAt
      ? [`joined ${monthWords(standing.joinedAt, timeZone)}`]
      : []),
    ...(standing?.leftAt
      ? [`left the program ${dayWords(standing.leftAt, timeZone, now)}`]
      : []),
    `${count(claimed)} ${claimed === 1 ? "reward" : "rewards"} claimed`,
  ].join(" · ");
}

/** "Noor", for "Noor’s balance". */
export const firstName = (name: string | undefined) =>
  name?.trim().split(/\s+/)[0] || undefined;

/** What one line of the points history says. */
export function ledgerWords(line: LedgerLine) {
  switch (line.type) {
    case "EARN":
      return "Earned on an order";
    case "CAMPAIGN_BONUS":
      return `Bonus from ${line.campaignName ?? "a campaign"}`;
    case "SIGNUP_BONUS":
      return "Bonus for joining";
    case "BIRTHDAY_BONUS":
      return "Birthday bonus";
    case "REDEEM":
      return line.rewardName
        ? `Spent on ${line.rewardName}`
        : "Spent at checkout";
    case "REDEEM_REVERSAL":
      return "Spent points given back";
    case "EARN_REVERSAL":
      return "Earned points taken back";
    case "SIGNUP_BONUS_REVERSAL":
      return "Joining bonus taken back";
    case "ADJUSTMENT":
      return `Adjustment: “${line.reason ?? "no reason given"}”${
        line.createdByName ? ` · by ${line.createdByName}` : ""
      }`;
    case "EXPIRY":
      return "Points expired";
    case "OWED_RECOVERY":
      return "Taken for points owed";
    default:
      return "Points changed";
  }
}

/** "+42", "−200" */
export const signed = (points: number | undefined) =>
  (points ?? 0) < 0 ? `−${count(-(points ?? 0))}` : `+${count(points ?? 0)}`;

// ───────────────────────── Add or take points ─────────────────────────

/** A manager moves this many points at once without an owner. */
export const MANAGER_AT_ONCE = 500;
/** A manager adds this many in 24 hours without an owner. */
export const MANAGER_IN_A_DAY = 1000;
/** Nobody moves more than this at once. */
export const MOST_AT_ONCE = 1_000_000;
/** An adjustment nobody decides lapses after this many days. */
export const WAITS_DAYS = 7;

export type AdjustForm = {
  way: "add" | "take";
  points: string;
  reason: string;
  note: string;
};
export type AdjustErrors = Partial<Record<keyof AdjustForm, string>>;
export const emptyAdjust: AdjustForm = {
  way: "add",
  points: "",
  reason: "",
  note: "",
};

/** The typed points as a whole number, 1 or more. */
function typedPoints(text: string) {
  const clean = text.trim().replaceAll(",", "");
  if (!/^\d{1,9}$/.test(clean)) return undefined;
  const value = Number(clean);
  return value >= 1 ? value : undefined;
}

export function checkAdjustment(
  form: AdjustForm,
  balance: number,
): { request?: AdjustmentRequest; errors: AdjustErrors } {
  const errors: AdjustErrors = {};
  const points = typedPoints(form.points);
  if (points === undefined)
    errors.points = "Give a whole number of points, 1 or more.";
  else if (points > MOST_AT_ONCE)
    errors.points = `One adjustment moves at most ${count(MOST_AT_ONCE)} points.`;
  else if (form.way === "take" && points > balance)
    errors.points =
      balance > 0
        ? `They hold ${pointsWords(balance)}. You cannot take more than that.`
        : "They hold no points to take.";
  const reason = form.reason.trim();
  if (!reason)
    errors.reason = "Say why. The guest reads this in their points history.";
  else if (reason.length > 255)
    errors.reason = "The reason is at most 255 characters.";
  if (form.note.length > 1000)
    errors.note = "The note is at most 1,000 characters.";
  if (Object.keys(errors).length > 0 || points === undefined) return { errors };
  return {
    errors,
    request: {
      points: form.way === "take" ? -points : points,
      reason,
      ...(form.note.trim() ? { internalNote: form.note.trim() } : {}),
    },
  };
}

/** Whether this many points wait for an owner when a manager moves them. */
export const waitsForOwner = (points: number, owner: boolean) =>
  !owner && Math.abs(points) > MANAGER_AT_ONCE;

/** What a manager is told about their limit, with the points typed so far. */
export function managerLimitWords(
  points: number | undefined,
  name: string | undefined,
) {
  const limit = `As a manager you can add or take up to ${count(MANAGER_AT_ONCE)} points at a time, and add up to ${count(MANAGER_IN_A_DAY)} in 24 hours.`;
  if (points === undefined || Math.abs(points) <= MANAGER_AT_ONCE)
    return `${limit} More than that waits for an owner to approve.`;
  const whose = firstName(name);
  return `${limit} ${pointsWords(Math.abs(points))} will wait for an owner to approve; ${
    whose ? `${whose}’s` : "the member’s"
  } balance does not change until then.`;
}

// ───────────────────────── Waiting for an owner ─────────────────────────

/** "+600 points for Noor Aziz" */
export const pendingTitle = (pending: Pending, name: string | undefined) =>
  `${signed(pending.points)} ${Math.abs(pending.points ?? 0) === 1 ? "point" : "points"} for ${name ?? "a member"}`;

/** "Asked Dec 26 by a manager · over the 500-point limit" */
export function pendingWhy(pending: Pending, timeZone: string, now: Date) {
  const why =
    pending.why === "OVER_DAILY_TOTAL"
      ? `over ${count(MANAGER_IN_A_DAY)} points added in 24 hours`
      : `over the ${count(MANAGER_AT_ONCE)}-point limit`;
  return `Asked ${dayWords(pending.requestedAt, timeZone, now)} by a manager · ${why}`;
}

/** "Lapses Jan 2 if nobody decides" */
export function pendingLapses(pending: Pending, timeZone: string, now: Date) {
  if (!pending.requestedAt) return "";
  const end = new Date(
    new Date(pending.requestedAt).getTime() + WAITS_DAYS * 86_400_000,
  );
  return `Lapses ${dayWords(end.toISOString(), timeZone, now)} if nobody decides`;
}

// ───────────────────────── Put in a tier ─────────────────────────

export type OverrideForm = {
  tierId: string;
  until: "cleared" | "date";
  /** A day on the restaurant's clock. */
  date: string;
  note: string;
};
export type OverrideErrors = Partial<Record<keyof OverrideForm, string>>;

export function overrideFormOf(
  member: MemberDetail | undefined,
  timeZone: string,
): OverrideForm {
  const held = member?.tierOverride?.inForce ? member.tierOverride : undefined;
  return {
    tierId: held?.tierId ?? "",
    until: held?.until ? "date" : "cleared",
    date: held?.until ? clockIn(new Date(held.until), timeZone).date : "",
    note: "",
  };
}

export function checkOverride(
  form: OverrideForm,
  timeZone: string,
  now: Date,
): { request?: TierOverrideRequest; errors: OverrideErrors } {
  const errors: OverrideErrors = {};
  if (!form.tierId) errors.tierId = "Choose the tier.";
  // The whole of the day named, on the restaurant's clock.
  const end =
    form.until === "date" ? momentOf(form.date, "23:59", timeZone) : undefined;
  if (form.until === "date" && !end) errors.date = "Give the last day.";
  else if (end && end <= now) errors.date = "The day must be today or later.";
  if (form.note.length > 255) errors.note = "This is at most 255 characters.";
  if (Object.keys(errors).length > 0) return { errors };
  return {
    errors,
    request: {
      tierId: form.tierId,
      ...(end ? { until: end.toISOString() } : {}),
      ...(form.note.trim() ? { note: form.note.trim() } : {}),
    },
  };
}

// ───────────────────────── Refusals ─────────────────────────

const refusals: Record<string, string> = {
  LOYALTY_ADJUSTMENT_SELF:
    "You cannot change your own points. Ask another manager or an owner.",
  LOYALTY_ADJUSTMENT_OVER_LIMIT:
    "That is more points than one adjustment can move. Use a smaller number.",
  LOYALTY_INSUFFICIENT_POINTS:
    "They do not hold that many points now. Reload to see their balance.",
  LOYALTY_MEMBER_NOT_FOUND:
    "This guest is not a rewards member, or their account was removed.",
  LOYALTY_MEMBERSHIP_LEFT:
    "This guest left the program, so their points cannot change.",
  LOYALTY_PENDING_ADJUSTMENT_DECIDED:
    "This one was already decided, or it lapsed. The list is up to date now.",
  LOYALTY_PENDING_ADJUSTMENT_NOT_FOUND:
    "This one is no longer waiting. The list is up to date now.",
  LOYALTY_OVERRIDE_END_PAST: "The day must be today or later.",
  LOYALTY_TIER_UNKNOWN:
    "That tier no longer exists or is archived. Choose another.",
  LOYALTY_INVALID_FILTER:
    "Choose a tier or “No tier”, not both. Clear the filters and try again.",
  LOYALTY_CURSOR_INVALID:
    "The list changed while it was open. Reload to see it from the top.",
};

/** What to tell the person when the backend refuses. */
export function memberProblem(error: unknown): string {
  if (error instanceof ApiProblem && error.code && refusals[error.code])
    return refusals[error.code] as string;
  return problemText(error);
}

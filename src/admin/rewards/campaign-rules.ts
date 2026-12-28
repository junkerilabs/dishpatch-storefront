import type { CampaignRequest, CampaignResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { problemText } from "../problems";
import { clockIn, momentOf } from "../promos/promo-rules";

// The words and checks of a rewards campaign: extra points on top of what
// the program gives. Which campaigns apply to an order is the backend's to
// decide; this says one campaign in plain words and refuses a form the
// backend would refuse. Only a kind's own fields are sent.

const count = (value: number) => value.toLocaleString("en-US");
const points = (value: number) =>
  `${count(value)} ${value === 1 ? "point" : "points"}`;

export type CampaignKind = CampaignRequest["type"];
export const campaignKinds: readonly { value: CampaignKind; label: string }[] =
  [
    { value: "MULTIPLIER", label: "More points" },
    { value: "ITEM_BONUS", label: "Item bonus" },
    { value: "FIRST_ORDER", label: "First order" },
    { value: "BIRTHDAY", label: "Birthday" },
  ];

/** What each kind does, under the choice. */
export const kindNotes: Record<CampaignKind, string> = {
  MULTIPLIER:
    "Orders earn more points. When two of these apply to an order, only the bigger one counts.",
  ITEM_BONUS: "Each of the chosen items in an order earns extra points.",
  FIRST_ORDER: "A member’s first order earns extra points.",
  BIRTHDAY:
    "Members get points on their birthday, at every location, whatever the day of the week.",
};

export type Day = CampaignRequest["daysOfWeek"][number];
export const days: readonly { value: Day; short: string; plural: string }[] = [
  { value: "MONDAY", short: "Mon", plural: "Mondays" },
  { value: "TUESDAY", short: "Tue", plural: "Tuesdays" },
  { value: "WEDNESDAY", short: "Wed", plural: "Wednesdays" },
  { value: "THURSDAY", short: "Thu", plural: "Thursdays" },
  { value: "FRIDAY", short: "Fri", plural: "Fridays" },
  { value: "SATURDAY", short: "Sat", plural: "Saturdays" },
  { value: "SUNDAY", short: "Sun", plural: "Sundays" },
];

export type CampaignForm = {
  name: string;
  kind: CampaignKind;
  multiplier: string;
  bonusPoints: string;
  menuItemIds: string[];
  daysOfWeek: Day[];
  locationIds: string[];
  minTierId: string;
  /** Days on the restaurant's clock; empty for none. */
  startDate: string;
  endDate: string;
  active: boolean;
  /** Kept as it is: this screen does not set it. */
  description: string | undefined;
};
export type CampaignErrors = Partial<Record<keyof CampaignForm, string>>;

export function campaignFormOf(
  campaign: CampaignResponse | undefined,
  timeZone: string,
): CampaignForm {
  const day = (instant: string | undefined) =>
    instant ? clockIn(new Date(instant), timeZone).date : "";
  return {
    name: campaign?.name ?? "",
    kind: campaign?.type ?? "MULTIPLIER",
    multiplier: campaign?.multiplier ? String(Number(campaign.multiplier)) : "",
    bonusPoints: campaign?.bonusPoints ? String(campaign.bonusPoints) : "",
    menuItemIds: campaign?.menuItemIds ?? [],
    daysOfWeek: campaign?.daysOfWeek ?? [],
    locationIds: campaign?.locationIds ?? [],
    minTierId: campaign?.minTierId ?? "",
    startDate: day(campaign?.startsAt),
    endDate: day(campaign?.endsAt),
    active: campaign?.active ?? true,
    description: campaign?.description,
  };
}

/** Checks a campaign as the backend will, with only its kind's fields. */
export function checkCampaign(
  form: CampaignForm,
  timeZone: string,
): { request?: CampaignRequest; errors: CampaignErrors } {
  const errors: CampaignErrors = {};
  const name = form.name.trim();
  if (!name) errors.name = "Give the campaign a name.";
  else if (name.length > 100) errors.name = "A name is at most 100 characters.";

  const terms: Partial<CampaignRequest> = {};
  if (form.kind === "MULTIPLIER") {
    const text = form.multiplier.trim().replace(/[×x]$/i, "");
    const times = /^\d{1,2}(\.\d{1,2})?$/.test(text) ? Number(text) : 0;
    if (times > 1 && times <= 10) terms.multiplier = times.toFixed(2);
    else
      errors.multiplier =
        "Give a number above 1 and at most 10, such as 2 or 1.5.";
  } else {
    const text = form.bonusPoints.trim().replaceAll(",", "");
    const bonus = /^\d{1,7}$/.test(text) ? Number(text) : 0;
    if (bonus >= 1 && bonus <= 1_000_000) terms.bonusPoints = bonus;
    else
      errors.bonusPoints =
        "Give a whole number of points, from 1 to 1,000,000.";
  }
  if (form.kind === "ITEM_BONUS" && form.menuItemIds.length === 0)
    errors.menuItemIds = "Choose at least one item that earns the bonus.";
  if (form.kind === "ITEM_BONUS" && form.menuItemIds.length > 100)
    errors.menuItemIds = "A campaign names at most 100 items.";

  const start = form.startDate
    ? momentOf(form.startDate, "00:00", timeZone)
    : undefined;
  const end = form.endDate
    ? momentOf(form.endDate, "23:59", timeZone)
    : undefined;
  if (form.startDate && !start) errors.startDate = "That is not a day.";
  if (form.endDate && !end) errors.endDate = "That is not a day.";
  if (start && end && end <= start)
    errors.endDate = "It must end on or after the day it starts.";

  if (Object.keys(errors).length > 0) return { errors };
  const birthday = form.kind === "BIRTHDAY";
  return {
    errors,
    request: {
      name,
      type: form.kind,
      ...terms,
      menuItemIds: form.kind === "ITEM_BONUS" ? form.menuItemIds : [],
      // A birthday has no days or locations: the nightly job pays it.
      daysOfWeek: birthday
        ? []
        : days
            .map(({ value }) => value)
            .filter((value) => form.daysOfWeek.includes(value)),
      locationIds: birthday ? [] : form.locationIds,
      ...(form.minTierId ? { minTierId: form.minTierId } : {}),
      ...(start ? { startsAt: start.toISOString() } : {}),
      ...(end ? { endsAt: end.toISOString() } : {}),
      ...(form.description ? { description: form.description } : {}),
      active: form.active,
    },
  };
}

export type CampaignWords = {
  timeZone: string;
  itemName: (id: string) => string | undefined;
  tierName: (id: string) => string | undefined;
  locationName: (id: string) => string | undefined;
};

type Terms = Pick<
  CampaignRequest,
  | "type"
  | "multiplier"
  | "bonusPoints"
  | "menuItemIds"
  | "daysOfWeek"
  | "locationIds"
  | "minTierId"
  | "startsAt"
  | "endsAt"
>;

const listed = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;

/** "2× points", "50 extra points for each Sel roti", "100 points on their birthday" */
export function campaignGives(terms: Terms, words: CampaignWords) {
  const bonus = terms.bonusPoints ?? 0;
  if (terms.type === "MULTIPLIER")
    return `${Number(terms.multiplier ?? 1)}× points`;
  if (terms.type === "ITEM_BONUS") {
    const ids = terms.menuItemIds ?? [];
    const names = ids.flatMap((id) => words.itemName(id) ?? []);
    // A manager's screen does not load the menu, and an item can be gone:
    // then the items are counted, not named.
    const shown =
      names.length < ids.length
        ? [ids.length === 1 ? "chosen item" : `of ${ids.length} chosen items`]
        : names.length > 3
          ? [...names.slice(0, 2), `${names.length - 2} more items`]
          : names;
    return `${count(bonus)} extra ${bonus === 1 ? "point" : "points"} for each ${listed(shown) || "chosen item"}`;
  }
  if (terms.type === "FIRST_ORDER")
    return `${count(bonus)} extra ${bonus === 1 ? "point" : "points"} on their first order`;
  return `${points(bonus)} on their birthday`;
}

/** "on Tuesdays", "on Saturdays and Sundays", or "" for every day. */
export function daysWords(chosen: readonly Day[] | undefined) {
  const names = days
    .filter(({ value }) => chosen?.includes(value))
    .map(({ plural }) => plural);
  if (names.length === 0 || names.length === days.length) return "";
  return `on ${
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
  }`;
}

const dayWords = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(instant));

/** The whole campaign in one sentence, shown before saving. */
export function campaignSentence(terms: Terms, words: CampaignWords) {
  const who = terms.minTierId
    ? `${words.tierName(terms.minTierId) ?? "Higher-tier"} members and above`
    : "Every member";
  const birthday = terms.type === "BIRTHDAY";
  const verb = birthday
    ? terms.minTierId
      ? "get"
      : "gets"
    : terms.minTierId
      ? "earn"
      : "earns";
  const where = birthday
    ? undefined
    : terms.locationIds?.length
      ? `at ${terms.locationIds
          .map((id) => words.locationName(id) ?? "one location")
          .join(" and ")}`
      : "at every location";
  const when =
    terms.startsAt && terms.endsAt
      ? `from ${dayWords(terms.startsAt, words.timeZone)} to ${dayWords(terms.endsAt, words.timeZone)}`
      : terms.startsAt
        ? `from ${dayWords(terms.startsAt, words.timeZone)}, with no end date`
        : terms.endsAt
          ? `until ${dayWords(terms.endsAt, words.timeZone)}`
          : "with no end date";
  const what = [
    campaignGives(terms, words),
    birthday ? "" : daysWords(terms.daysOfWeek),
  ]
    .filter(Boolean)
    .join(" ");
  return `${who} ${verb} ${[what, where, when].filter(Boolean).join(", ")}.`;
}

export const campaignStatusWords: Record<
  NonNullable<CampaignResponse["status"]>,
  string
> = {
  ACTIVE: "On",
  PAUSED: "Paused",
  SCHEDULED: "Not started yet",
  ENDED: "Ended",
  ARCHIVED: "Archived",
};

/** "Reached 214 members · 9,840 points given" */
export function campaignReach(
  campaign: Pick<CampaignResponse, "membersReached" | "pointsAwarded">,
) {
  const reached = campaign.membersReached ?? 0;
  if (reached === 0 && !campaign.pointsAwarded) return "No points given yet";
  return `Reached ${count(reached)} ${reached === 1 ? "member" : "members"} · ${points(campaign.pointsAwarded ?? 0)} given`;
}

const refusals: Record<string, string> = {
  LOYALTY_CAMPAIGN_LIMIT:
    "The program has as many campaigns as it may. Archive one first.",
  LOYALTY_TIER_UNKNOWN:
    "The tier this names no longer exists or is archived. Choose another.",
  LOYALTY_MENU_ITEM_UNKNOWN:
    "An item this names is no longer on the menu. Untick it and save again.",
  LOYALTY_LOCATION_UNKNOWN:
    "A location this names no longer exists or is archived. Untick it and save again.",
  LOYALTY_ARCHIVED: "This is archived. Bring it back before changing it.",
  LOYALTY_INVALID_PERIOD: "It must end on or after the day it starts.",
};

/** What to tell the person when the backend refuses. */
export function campaignProblem(error: unknown): string {
  if (error instanceof ApiProblem && error.code && refusals[error.code])
    return refusals[error.code] as string;
  return problemText(error);
}

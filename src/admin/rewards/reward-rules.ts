import type {
  RewardRequest,
  RewardResponse,
  SettingsRequest,
  SettingsResponse,
  TierRequest,
  TierResponse,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatMoney } from "@/lib/money";
import { problemText } from "../problems";
import {
  clockIn,
  momentOf,
  typedAmount,
  typedCount,
} from "../promos/promo-rules";

// The words and checks of the rewards program. What a guest earns and gets
// is the backend's to work out; this says the rules an owner types in plain
// words, with examples made from those same rules, and refuses a form the
// backend would refuse.

const money = (amount: number | string, currency: string | undefined) =>
  currency
    ? formatMoney({ amount: Number(amount).toFixed(2), currency })
    : Number(amount).toFixed(2);
const count = (value: number) => value.toLocaleString("en-US");
const points = (value: number) =>
  `${count(value)} ${value === 1 ? "point" : "points"}`;

// ───────────────────────── The program ─────────────────────────

export type ProgramForm = {
  enabled: boolean;
  pointsPerDollar: string;
  signupBonus: string;
  pointsDiscountEnabled: boolean;
  redeemPoints: string;
  redeemValue: string;
  minRedeemPoints: string;
  maxRedeemPercent: string;
  expiryEnabled: boolean;
  expiryMonths: string;
  tiersEnabled: boolean;
  tierWindowMonths: string;
  locationIds: string[];
};
export type ProgramErrors = Partial<Record<keyof ProgramForm, string>>;

/** The program as the form shows it. One never saved starts with usual rules. */
export function programFormOf(
  settings: SettingsResponse | undefined,
): ProgramForm {
  return {
    enabled: settings?.enabled ?? false,
    pointsPerDollar: settings?.pointsPerDollar
      ? String(Number(settings.pointsPerDollar))
      : "1",
    signupBonus: String(settings?.signupBonus ?? 0),
    pointsDiscountEnabled: settings?.pointsDiscountEnabled ?? true,
    redeemPoints: String(settings?.redeemPoints ?? 100),
    redeemValue: settings?.redeemValue ?? "5.00",
    minRedeemPoints: String(
      settings?.minRedeemPoints ?? settings?.redeemPoints ?? 100,
    ),
    maxRedeemPercent: String(settings?.maxRedeemPercent ?? 50),
    expiryEnabled: settings?.expiryEnabled ?? false,
    expiryMonths: String(settings?.expiryMonths ?? 12),
    tiersEnabled: settings?.tiersEnabled ?? false,
    tierWindowMonths: String(settings?.tierWindowMonths ?? 12),
    locationIds: settings?.locationIds ?? [],
  };
}

const whole = (text: string, least: number, most: number) => {
  const clean = text.trim();
  if (!/^\d{1,8}$/.test(clean)) return undefined;
  const value = Number(clean);
  return value >= least && value <= most ? value : undefined;
};

/** Checks the program as the backend will, and builds the request. */
export function checkProgram(form: ProgramForm): {
  request?: SettingsRequest;
  errors: ProgramErrors;
} {
  const errors: ProgramErrors = {};
  const rate = /^\d{1,4}(\.\d{1,2})?$/.test(form.pointsPerDollar.trim())
    ? Number(form.pointsPerDollar)
    : Number.NaN;
  if (!(rate >= 0 && rate <= 1000))
    errors.pointsPerDollar = "Give a number from 0 to 1,000, such as 1.";
  const bonus = whole(form.signupBonus, 0, 1_000_000);
  if (bonus === undefined)
    errors.signupBonus = "Give a whole number, or 0 for none.";
  const block = whole(form.redeemPoints, 1, 1_000_000);
  if (block === undefined)
    errors.redeemPoints = "Give a whole number of points, 1 or more.";
  const value = typedAmount(form.redeemValue);
  if (!value || Number(value) < 0.01 || Number(value) > 10_000)
    errors.redeemValue = "Give an amount from 0.01 to 10,000.00.";
  const least = whole(form.minRedeemPoints, 1, 1_000_000);
  if (least === undefined)
    errors.minRedeemPoints = "Give a whole number of points, 1 or more.";
  else if (block !== undefined && least < block)
    errors.minRedeemPoints = `It cannot be fewer than one block of ${points(block)}.`;
  const share = whole(form.maxRedeemPercent, 1, 100);
  if (share === undefined)
    errors.maxRedeemPercent = "Give a whole number from 1 to 100.";
  const expiry = whole(form.expiryMonths, 1, 120);
  if (expiry === undefined)
    errors.expiryMonths = "Give a number of months from 1 to 120.";
  const window = whole(form.tierWindowMonths, 0, 120);
  if (window === undefined)
    errors.tierWindowMonths =
      "Give a number of months up to 120, or 0 for all time.";
  if (
    Object.keys(errors).length > 0 ||
    bonus === undefined ||
    block === undefined ||
    !value ||
    least === undefined ||
    share === undefined ||
    expiry === undefined ||
    window === undefined
  )
    return { errors };
  return {
    errors,
    request: {
      enabled: form.enabled,
      pointsPerDollar: rate.toFixed(2),
      signupBonus: bonus,
      pointsDiscountEnabled: form.pointsDiscountEnabled,
      redeemPoints: block,
      redeemValue: value,
      minRedeemPoints: least,
      maxRedeemPercent: share,
      expiryEnabled: form.expiryEnabled,
      expiryMonths: expiry,
      tiersEnabled: form.tiersEnabled,
      tierWindowMonths: window,
      locationIds: form.locationIds,
    },
  };
}

type Rules = Pick<
  SettingsRequest,
  | "pointsPerDollar"
  | "pointsDiscountEnabled"
  | "redeemPoints"
  | "redeemValue"
  | "minRedeemPoints"
  | "maxRedeemPercent"
>;

/** What a balance takes off, in whole blocks, as the backend counts it. */
export function worthOf(balance: number, rules: Rules) {
  const blocks = Math.floor(balance / Math.max(1, rules.redeemPoints));
  return blocks * Number(rules.redeemValue);
}

/** Points for an order of this many whole currency units. */
export const earnedOn = (paid: number, rules: Rules, multiplier = 1) =>
  Math.floor(Math.floor(paid) * Number(rules.pointsPerDollar) * multiplier);

/**
 * An example made from the rules as typed: what a $40 order earns, and what
 * two blocks of points take off it.
 */
export function programExample(rules: Rules, currency: string | undefined) {
  const order = 40;
  const earns = `A ${money(order, currency)} order earns ${points(earnedOn(order, rules))}.`;
  if (!rules.pointsDiscountEnabled)
    return `${earns} Members do not pay with points; they spend them on rewards.`;
  const spend = Math.max(rules.redeemPoints * 2, rules.minRedeemPoints);
  const most = (order * rules.maxRedeemPercent) / 100;
  return `${earns} ${points(spend)} take ${money(worthOf(spend, rules), currency)} off, and points pay at most ${money(most, currency)} of this order.`;
}

/** What members hold, as `GET /loyalty/stats` says. */
export type Held = {
  members: number | undefined;
  points: number | undefined;
};

/**
 * Said before a change that makes points worth less: how many points members
 * hold, and what they are worth before and after. Nothing when the change
 * does not lower their worth, or nobody holds any.
 */
export function lowerWorthWarning(
  before: Rules | undefined,
  after: Rules,
  held: Held,
  currency: string | undefined,
) {
  if (!before || !held.points) return undefined;
  const perPoint = (rules: Rules) =>
    rules.pointsDiscountEnabled
      ? Number(rules.redeemValue) / Math.max(1, rules.redeemPoints)
      : 0;
  if (perPoint(after) >= perPoint(before)) return undefined;
  const who =
    held.members === undefined
      ? "Members hold"
      : `${count(held.members)} ${held.members === 1 ? "member holds" : "members hold"}`;
  const now = money(worthOf(held.points, before), currency);
  const then = after.pointsDiscountEnabled
    ? `${money(worthOf(held.points, after), currency)} after this change`
    : "nothing at checkout after this change";
  return `This makes points worth less. ${who} ${points(held.points)}, worth ${now} now and ${then}.`;
}

/** Said when the program is switched off in the form. */
export function offWarning(held: Held) {
  const kept = held.points
    ? `Members keep their ${points(held.points)}`
    : "Members keep their points";
  return `Turning the program off: guests stop earning points and cannot spend points or claim rewards. ${kept}, and can use them again when you turn it back on.`;
}

/** The summary tiles: "1 point", "for every $1 spent". */
export function programTiles(
  settings: SettingsResponse,
  currency: string | undefined,
) {
  const rate = Number(settings.pointsPerDollar ?? 0);
  const unit = currency
    ? formatMoney({ amount: "1.00", currency }).replace(/\.00$/, "")
    : "1";
  return [
    {
      label: "Earning",
      value: `${rate.toLocaleString("en-US")} ${rate === 1 ? "point" : "points"}`,
      note: `for every ${unit} spent`,
    },
    settings.pointsDiscountEnabled
      ? {
          label: "Spending",
          value: points(settings.redeemPoints ?? 0),
          note: `take ${money(settings.redeemValue ?? "0", currency)} off an order`,
        }
      : {
          label: "Spending",
          value: "On rewards",
          note: "members do not pay with points",
        },
    ...(settings.signupBonus
      ? [
          {
            label: "First order",
            value: points(settings.signupBonus),
            note: "with a member’s first order",
          },
        ]
      : []),
    ...(settings.expiryEnabled
      ? [
          {
            label: "Expiry",
            value: `${settings.expiryMonths} months`,
            note: "without an order, points expire",
          },
        ]
      : []),
  ];
}

// ───────────────────────── A reward ─────────────────────────

export type RewardKind = RewardRequest["type"];
export const rewardKinds: readonly { value: RewardKind; label: string }[] = [
  { value: "FREE_ITEM", label: "Free item" },
  { value: "AMOUNT_OFF", label: "Amount off" },
  { value: "PERCENT_OFF", label: "Percent off" },
];

export type RewardForm = {
  name: string;
  description: string;
  pointsCost: string;
  kind: RewardKind;
  menuItemId: string;
  amountOff: string;
  percentOff: string;
  maxDiscount: string;
  minSubtotal: string;
  minTierId: string;
  maxRedemptions: string;
  maxPerMember: string;
  /** Days on the restaurant's clock; empty for none. */
  startDate: string;
  endDate: string;
  active: boolean;
  locationIds: string[];
  /** Kept as they are: this screen does not set them. */
  displayOrder: number;
  imageUrl: string | undefined;
};
export type RewardErrors = Partial<Record<keyof RewardForm, string>>;

export function rewardFormOf(
  reward: RewardResponse | undefined,
  timeZone: string,
): RewardForm {
  const day = (instant: string | undefined) =>
    instant ? clockIn(new Date(instant), timeZone).date : "";
  return {
    name: reward?.name ?? "",
    description: reward?.description ?? "",
    pointsCost: reward?.pointsCost ? String(reward.pointsCost) : "",
    kind: reward?.type ?? "FREE_ITEM",
    menuItemId: reward?.menuItemId ?? "",
    amountOff: reward?.amountOff ?? "",
    percentOff: reward?.percentOff ? String(reward.percentOff) : "",
    maxDiscount: reward?.maxDiscount ?? "",
    minSubtotal: reward?.minSubtotal ?? "",
    minTierId: reward?.minTierId ?? "",
    maxRedemptions: reward?.maxRedemptions ? String(reward.maxRedemptions) : "",
    maxPerMember: reward?.maxPerMember ? String(reward.maxPerMember) : "",
    startDate: day(reward?.startsAt),
    endDate: day(reward?.endsAt),
    active: reward?.active ?? true,
    locationIds: reward?.locationIds ?? [],
    displayOrder: reward?.displayOrder ?? 0,
    imageUrl: reward?.imageUrl,
  };
}

/** Checks a reward as the backend will, with only its kind's fields. */
export function checkReward(
  form: RewardForm,
  timeZone: string,
): { request?: RewardRequest; errors: RewardErrors } {
  const errors: RewardErrors = {};
  const name = form.name.trim();
  if (!name) errors.name = "Give the reward a name guests will read.";
  else if (name.length > 100) errors.name = "A name is at most 100 characters.";
  if (form.description.length > 1000)
    errors.description = "The description is at most 1,000 characters.";
  const cost = whole(form.pointsCost, 1, 10_000_000);
  if (cost === undefined)
    errors.pointsCost = "Give what it costs in points, 1 or more.";

  const terms: Partial<RewardRequest> = {};
  if (form.kind === "FREE_ITEM") {
    if (form.menuItemId) terms.menuItemId = form.menuItemId;
    else errors.menuItemId = "Choose the item that is free.";
  }
  if (form.kind === "AMOUNT_OFF") {
    const amount = typedAmount(form.amountOff);
    if (amount && Number(amount) > 0) terms.amountOff = amount;
    else errors.amountOff = "Give an amount more than zero, such as 5.00.";
  }
  if (form.kind === "PERCENT_OFF") {
    const percent = whole(form.percentOff, 1, 100);
    if (percent) terms.percentOff = percent;
    else errors.percentOff = "Give a whole number from 1 to 100.";
    if (form.maxDiscount.trim()) {
      const cap = typedAmount(form.maxDiscount);
      if (cap && Number(cap) > 0) terms.maxDiscount = cap;
      else
        errors.maxDiscount =
          "Give an amount more than zero, or leave it empty for no cap.";
    }
  }
  if (form.minSubtotal.trim()) {
    const least = typedAmount(form.minSubtotal);
    if (least) terms.minSubtotal = least;
    else errors.minSubtotal = "Give an amount, such as 20.00.";
  }
  for (const [field, most] of [
    ["maxRedemptions", 10_000_000],
    ["maxPerMember", 1000],
  ] as const) {
    if (!form[field].trim()) continue;
    const limit = typedCount(form[field]);
    if (limit && limit <= most) terms[field] = limit;
    else
      errors[field] =
        `Give a whole number from 1 to ${count(most)}, or leave it empty.`;
  }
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

  if (Object.keys(errors).length > 0 || cost === undefined) return { errors };
  return {
    errors,
    request: {
      name,
      type: form.kind,
      pointsCost: cost,
      ...(form.description.trim()
        ? { description: form.description.trim() }
        : {}),
      ...terms,
      ...(form.minTierId ? { minTierId: form.minTierId } : {}),
      ...(start ? { startsAt: start.toISOString() } : {}),
      ...(end ? { endsAt: end.toISOString() } : {}),
      active: form.active,
      locationIds: form.locationIds,
      displayOrder: form.displayOrder,
      ...(form.imageUrl ? { imageUrl: form.imageUrl } : {}),
    },
  };
}

export type RewardWords = {
  currency: string | undefined;
  timeZone: string;
  itemName: (id: string) => string | undefined;
  tierName: (id: string) => string | undefined;
  locationName: (id: string) => string | undefined;
};

type RewardTerms = Pick<
  RewardRequest,
  | "type"
  | "pointsCost"
  | "menuItemId"
  | "amountOff"
  | "percentOff"
  | "maxDiscount"
  | "minSubtotal"
  | "minTierId"
  | "locationIds"
  | "startsAt"
  | "endsAt"
  | "maxRedemptions"
  | "maxPerMember"
>;

/** "a free Sel roti", "$5.00 off an order", "10% off an order, up to $8.00" */
export function rewardGives(
  terms: Pick<
    RewardTerms,
    "type" | "menuItemId" | "amountOff" | "percentOff" | "maxDiscount"
  >,
  words: RewardWords,
) {
  if (terms.type === "FREE_ITEM")
    return `a free ${(terms.menuItemId && words.itemName(terms.menuItemId)) ?? "item"}`;
  if (terms.type === "AMOUNT_OFF")
    return `${money(terms.amountOff ?? 0, words.currency)} off an order`;
  return `${terms.percentOff}% off an order${
    terms.maxDiscount
      ? `, up to ${money(terms.maxDiscount, words.currency)}`
      : ""
  }`;
}

const dayWords = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(instant));

/** The whole reward in one sentence, shown before saving. */
export function rewardSentence(terms: RewardTerms, words: RewardWords) {
  const who = terms.minTierId
    ? `${words.tierName(terms.minTierId) ?? "Higher-tier"} members`
    : "Members";
  const where = terms.locationIds?.length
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
  const limits = [
    ...(terms.minSubtotal && Number(terms.minSubtotal) > 0
      ? [`On orders of ${money(terms.minSubtotal, words.currency)} or more`]
      : []),
    ...(terms.maxPerMember
      ? [
          terms.maxPerMember === 1
            ? "Once per member"
            : `${count(terms.maxPerMember)} times per member`,
        ]
      : []),
    ...(terms.maxRedemptions
      ? [`${count(terms.maxRedemptions)} times in all`]
      : []),
  ];
  return [
    `${who} with ${points(terms.pointsCost)} can claim ${rewardGives(terms, words)}, ${where}, ${when}`,
    ...limits,
  ]
    .map((part) => `${part}.`)
    .join(" ");
}

export const rewardStatusWords: Record<
  NonNullable<RewardResponse["status"]>,
  string
> = {
  ACTIVE: "On",
  PAUSED: "Switched off",
  SCHEDULED: "Not started yet",
  EXPIRED: "Ended",
  SOLD_OUT: "All claimed",
  ARCHIVED: "Archived",
};

// ───────────────────────── A tier ─────────────────────────

export type TierForm = {
  name: string;
  minPoints: string;
  earnMultiplier: string;
  benefits: string;
  active: boolean;
};
export type TierErrors = Partial<Record<keyof TierForm, string>>;

export const tierFormOf = (tier: TierResponse | undefined): TierForm => ({
  name: tier?.name ?? "",
  minPoints: tier?.minPoints !== undefined ? String(tier.minPoints) : "",
  earnMultiplier: tier?.earnMultiplier
    ? String(Number(tier.earnMultiplier))
    : "1",
  benefits: tier?.benefits ?? "",
  active: tier?.active ?? true,
});

export function checkTier(form: TierForm): {
  request?: TierRequest;
  errors: TierErrors;
} {
  const errors: TierErrors = {};
  const name = form.name.trim();
  if (!name) errors.name = "Give the tier a name, such as Gold.";
  else if (name.length > 50) errors.name = "A name is at most 50 characters.";
  const least = whole(form.minPoints, 0, 10_000_000);
  if (least === undefined)
    errors.minPoints = "Give the points that reach it, 0 or more.";
  const times = /^\d{1,2}(\.\d{1,2})?$/.test(form.earnMultiplier.trim())
    ? Number(form.earnMultiplier)
    : Number.NaN;
  if (!(times >= 1 && times <= 10))
    errors.earnMultiplier = "Give a number from 1 to 10, such as 1.5.";
  if (form.benefits.length > 1000)
    errors.benefits = "This is at most 1,000 characters.";
  if (Object.keys(errors).length > 0 || least === undefined) return { errors };
  return {
    errors,
    request: {
      name,
      minPoints: least,
      earnMultiplier: times.toFixed(2),
      ...(form.benefits.trim() ? { benefits: form.benefits.trim() } : {}),
      active: form.active,
    },
  };
}

/** "500 points in the last 12 months", "From the first order" */
export function tierReach(minPoints: number, windowMonths: number | undefined) {
  if (minPoints === 0) return "From the first order";
  return windowMonths
    ? `${points(minPoints)} in the last ${windowMonths === 1 ? "month" : `${windowMonths} months`}`
    : `${points(minPoints)} in all`;
}

/** An example of what the tier's multiplier does to one order. */
export function tierExample(
  tier: TierRequest,
  rules: Rules | undefined,
  windowMonths: number | undefined,
  currency: string | undefined,
) {
  const reach = `${tier.name}: ${tierReach(tier.minPoints, windowMonths).replace(/^F/, "f")}.`;
  if (!rules) return reach;
  const order = 40;
  const plain = earnedOn(order, rules);
  const more = earnedOn(order, rules, Number(tier.earnMultiplier));
  return more === plain
    ? `${reach} A ${money(order, currency)} order earns ${points(plain)}, the same as for every member.`
    : `${reach} A ${money(order, currency)} order earns ${points(more)}, not ${count(plain)}.`;
}

/** "1,052 guests" */
export const memberWords = (members: number | undefined) =>
  members === undefined
    ? ""
    : `${count(members)} ${members === 1 ? "guest" : "guests"}`;

// ───────────────────────── Refusals ─────────────────────────

const refusals: Record<string, string> = {
  LOYALTY_TIER_NAME_TAKEN:
    "Another tier already has this name. Capitals do not count. Choose another name.",
  LOYALTY_TIER_THRESHOLD_TAKEN:
    "Another tier already starts at these points. Give this one a different number.",
  LOYALTY_TIER_LIMIT:
    "The program has as many tiers as it may. Archive one first.",
  LOYALTY_REWARD_LIMIT:
    "The program has as many rewards as it may. Archive one first.",
  LOYALTY_TIER_UNKNOWN:
    "The tier this names no longer exists or is archived. Choose another.",
  LOYALTY_MENU_ITEM_UNKNOWN:
    "The menu item this names no longer exists. Choose another.",
  LOYALTY_LOCATION_UNKNOWN:
    "A location this names no longer exists or is archived. Untick it and save again.",
  LOYALTY_TIER_IN_USE:
    "A reward or a campaign still needs this tier as its smallest tier. Change that first, then archive the tier.",
  LOYALTY_ARCHIVED: "This is archived. Bring it back before changing it.",
};

/** What to tell the person when the backend refuses. */
export function rewardProblem(error: unknown): string {
  if (error instanceof ApiProblem && error.code && refusals[error.code])
    return refusals[error.code] as string;
  return problemText(error);
}

/** The first and last day of the month so far, on the restaurant's clock. */
export function monthSoFar(now: Date, timeZone: string) {
  const today = clockIn(now, timeZone).date;
  return { from: `${today.slice(0, 8)}01`, to: today, timeZone };
}

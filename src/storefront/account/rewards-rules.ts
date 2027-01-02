import type {
  HistoryEntry,
  MemberRewardResponse,
  MemberView,
} from "@/api/generated/model";
import { formatMoney } from "@/lib/money";

/** "1,250". */
export const count = (value: number) =>
  new Intl.NumberFormat("en-US").format(value);
/** "1 point", "1,250 points". */
export const pointsWords = (value: number | undefined) =>
  `${count(value ?? 0)} ${value === 1 ? "point" : "points"}`;

/** "+35" or "−200": a change to the balance, as the backend counted it. */
export const signed = (points: number | undefined) =>
  (points ?? 0) < 0 ? `−${count(-(points ?? 0))}` : `+${count(points ?? 0)}`;

const kinds: Record<string, string> = {
  EARN: "Earned on an order",
  CAMPAIGN_BONUS: "Bonus points",
  SIGNUP_BONUS: "Joining bonus",
  BIRTHDAY_BONUS: "Birthday bonus",
  REDEEM: "Used on an order",
  REDEEM_REVERSAL: "Points returned: the order was cancelled or refunded",
  EARN_REVERSAL: "Points taken back: the order was cancelled or refunded",
  SIGNUP_BONUS_REVERSAL: "Joining bonus taken back",
  ADJUSTMENT: "Changed by the restaurant",
  EXPIRY: "Points expired",
  OWED_RECOVERY: "Points owed, taken from new points",
};

/** One row of the points history, in words. */
export function historyLine(entry: HistoryEntry) {
  const type = entry.type ?? "";
  const label =
    type === "REDEEM" && entry.rewardName
      ? `Used for ${entry.rewardName}`
      : type === "CAMPAIGN_BONUS" && entry.campaignName
        ? `Bonus points: ${entry.campaignName}`
        : (kinds[type] ?? "Other change");
  // The restaurant's own note on a change it made by hand.
  return type === "ADJUSTMENT" && entry.reason
    ? `${label}: ${entry.reason}`
    : label;
}

/** What a reward gives, in words: "$5.00 off", "10% off (up to $8.00)". */
export function rewardGives(
  reward: MemberRewardResponse,
  currency: string | undefined,
) {
  const money = (amount: string | undefined) =>
    formatMoney({ amount, currency });
  if (reward.type === "AMOUNT_OFF" && money(reward.amountOff))
    return `${money(reward.amountOff)} off your order`;
  if (reward.type === "PERCENT_OFF" && reward.percentOff !== undefined)
    return `${reward.percentOff}% off your order${
      money(reward.maxDiscount) ? `, up to ${money(reward.maxDiscount)}` : ""
    }`;
  if (reward.type === "FREE_ITEM") return "A free item with your order";
  return undefined;
}

/** Why a reward cannot be used now, or undefined when it can. */
export function rewardMissing(
  reward: MemberRewardResponse,
  currency: string | undefined,
) {
  if (reward.unlocked) return undefined;
  switch (reward.reason) {
    case "NOT_ENOUGH_POINTS":
      return reward.pointsNeeded
        ? `${pointsWords(reward.pointsNeeded)} to go`
        : "You need more points";
    case "TIER_REQUIRED":
      return reward.minTierName
        ? `For ${reward.minTierName} members`
        : "For a higher tier";
    case "WRONG_LOCATION":
      return "Not offered at this location";
    case "SOLD_OUT":
      return "Sold out today";
    case "MEMBER_LIMIT":
      return "You have used this reward as often as it allows";
    case "BELOW_MIN_SUBTOTAL": {
      const least = formatMoney({ amount: reward.minSubtotal, currency });
      return least
        ? `For orders of ${least} or more`
        : "Your order is too small for it";
    }
    case "NOTHING_TO_DISCOUNT":
      return "Nothing in your order it applies to";
    default:
      return "Not available right now";
  }
}

export const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
/** The most days a month can have; February counts the 29th. */
export const daysIn = (month: number) =>
  [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 31;

/** "March 14, 2026", in the restaurant's time zone. */
export function dateWords(at: string | undefined, timeZone?: string) {
  if (!at) return "";
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return "";
  const format = (zone?: string) =>
    new Intl.DateTimeFormat("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: zone,
    }).format(when);
  try {
    return format(timeZone);
  } catch {
    return format();
  }
}

/**
 * What a member's points can take off an order now, as the backend works it
 * out: whole blocks only, and nothing below the fewest points one order may
 * use. No sums are done here. "usable" is the amount as money, or "" when
 * there is none to show; "tooFew" is true when paying with points is on and
 * the balance is not yet enough to use.
 */
export function usableValue(
  member: Pick<MemberView, "balance" | "balanceValue">,
  currency: string | undefined,
) {
  const value = member.balanceValue;
  // Absent means paying with points is off at this restaurant.
  if (value === undefined || value === null || !/^\d+(\.\d+)?$/.test(value))
    return { usable: "", tooFew: false };
  if (Number(value) <= 0)
    return { usable: "", tooFew: (member.balance ?? 0) > 0 };
  return { usable: formatMoney({ amount: value, currency }), tooFew: false };
}

/** "A free Gulab Jamun" inside a sentence: "a free Gulab Jamun". */
export const midSentence = (words: string) => words.replace(/^A(?= )/, "a");

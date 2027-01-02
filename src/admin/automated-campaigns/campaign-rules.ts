import type {
  AutomaticEmailRequest,
  AutomaticEmailResponse,
  AutomaticEmailResponseKind,
  AutomaticEmailResponseOffer,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatMoney } from "@/lib/money";
import { problemText } from "../problems";

export type Kind = AutomaticEmailResponseKind;
/** "Spend and save" is an amount off with a minimum order, as the backend has it. */
export type Offer = AutomaticEmailResponseOffer | "SPEND_AND_SAVE";

export type OfferWords = {
  currency?: string;
  itemName: (id: string) => string | undefined;
};

export type CampaignAbout = {
  kind: Kind;
  /** In the address: /admin/promos/automated/win-back. */
  slug: string;
  title: string;
  /** Who gets it, under its name. */
  who: (count: number) => string;
  /** What the number asks, and the numbers to pick from. */
  count?: { label: string; picks?: readonly number[] };
  /** An email without an offer makes sense. */
  mayBeWords: boolean;
};

/** The campaigns, in the order the admin lists them. */
export const automatedCampaigns: readonly CampaignAbout[] = [
  {
    kind: "WIN_BACK",
    slug: "win-back",
    title: "We miss you",
    who: (days) => `${days} days after their last order`,
    count: {
      label: "Days since the last order",
      picks: [30, 45, 60, 90],
    },
    mayBeWords: false,
  },
  {
    kind: "BIRTHDAY",
    slug: "birthday",
    title: "Birthday",
    who: (days) =>
      `${days === 1 ? "1 day" : `${days} days`} before their birthday`,
    count: {
      label: "Days before the birthday",
    },
    mayBeWords: false,
  },
  {
    kind: "WELCOME",
    slug: "welcome",
    title: "Welcome",
    who: () => "The day after their first order",
    mayBeWords: true,
  },
  {
    kind: "THANK_YOU",
    slug: "frequent-guest",
    title: "Frequent guest",
    who: (orders) => `After every ${nth(orders)} order`,
    count: {
      label: "Number of orders",
    },
    mayBeWords: true,
  },
];

export const kindOf = (kind: Kind | undefined) =>
  automatedCampaigns.find((one) => one.kind === kind);

/** 2nd, 5th, 21st. */
function nth(count: number) {
  const tens = count % 100;
  const ending =
    tens >= 11 && tens <= 13
      ? "th"
      : (["th", "st", "nd", "rd"][count % 10] ?? "th");
  return `${count}${ending}`;
}

export const offers: readonly { value: Offer; label: string }[] = [
  { value: "PERCENT_OFF", label: "Percent off" },
  { value: "AMOUNT_OFF", label: "Amount off" },
  { value: "SPEND_AND_SAVE", label: "Spend and save" },
  { value: "FREE_DISH", label: "Free item" },
  { value: "NONE", label: "No offer" },
];

/** The editor's fields, as they are typed. */
export type CampaignForm = {
  enabled: boolean;
  subject: string;
  message: string;
  offer: Offer;
  percentOff: string;
  amountOff: string;
  freeItemId: string;
  minimumOrder: string;
  validDays: string;
  afterCount: string;
  remind: boolean;
  includePast: boolean;
};

export const formOf = (email: AutomaticEmailResponse): CampaignForm => ({
  enabled: email.enabled ?? false,
  subject: email.subject ?? "",
  message: email.message ?? "",
  offer:
    email.offer === "AMOUNT_OFF" && email.minimumOrder
      ? "SPEND_AND_SAVE"
      : (email.offer ?? "NONE"),
  percentOff: plain(email.percentOff),
  amountOff: email.amountOff ?? "",
  freeItemId: email.freeItemId ?? "",
  minimumOrder: email.minimumOrder ?? "",
  validDays: String(email.validDays ?? 14),
  afterCount: String(email.afterCount ?? 1),
  remind: email.remind ?? false,
  includePast: email.includePast ?? false,
});

/** "15.00" as people type it: "15". */
const plain = (amount: string | undefined) =>
  amount?.replace(/\.0+$/, "") ?? "";

export type FormErrors = Partial<Record<keyof CampaignForm, string>>;

const amount = /^\d{1,5}(\.\d{1,2})?$/;
const whole = (typed: string, least: number, most: number) =>
  /^\d{1,3}$/.test(typed.trim()) &&
  Number(typed) >= least &&
  Number(typed) <= most;

/**
 * Reads the form: the request it makes, or what is missing. The backend has
 * the last word; this only answers sooner.
 */
export function checkForm(
  kind: Kind,
  form: CampaignForm,
): { errors: FormErrors; request?: AutomaticEmailRequest } {
  const errors: FormErrors = {};
  if (!form.subject.trim()) errors.subject = "Enter a subject.";
  if (!form.message.trim()) errors.message = "Write a few words.";
  const percent = form.percentOff.trim();
  const off = form.amountOff.trim();
  const least = form.minimumOrder.trim();
  const spend = form.offer === "SPEND_AND_SAVE";
  const anAmount = spend || form.offer === "AMOUNT_OFF";
  if (
    form.offer === "PERCENT_OFF" &&
    !(amount.test(percent) && Number(percent) > 0 && Number(percent) <= 100)
  )
    errors.percentOff = "Enter a percentage from 1 to 100.";
  if (anAmount && !(amount.test(off) && Number(off) > 0))
    errors.amountOff = "Enter an amount, such as 5.00.";
  if (spend && !(amount.test(least) && Number(least) > 0))
    errors.minimumOrder = "Enter an amount, such as 30.00.";
  else if (spend && !errors.amountOff && Number(off) > Number(least))
    errors.amountOff = "Enter less than the spend.";
  // While the email is off, the item can still be chosen later.
  if (form.offer === "FREE_DISH" && form.enabled && !form.freeItemId)
    errors.freeItemId = "Choose an item.";
  if (form.offer === "NONE" && form.enabled && !kindOf(kind)?.mayBeWords)
    errors.offer = "Choose an offer.";
  if (
    (form.offer === "PERCENT_OFF" || form.offer === "FREE_DISH") &&
    least &&
    !(amount.test(least) && Number(least) > 0)
  )
    errors.minimumOrder = "Enter an amount, or leave blank.";
  if (form.offer !== "NONE" && !whole(form.validDays, 1, 365))
    errors.validDays = "Enter a number of days from 1 to 365.";
  const [from, to] =
    kind === "BIRTHDAY" ? [1, 30] : kind === "THANK_YOU" ? [2, 50] : [1, 90];
  if (!whole(form.afterCount, from, to))
    errors.afterCount = `Enter a number from ${from} to ${to}.`;
  if (Object.keys(errors).length > 0) return { errors };
  return {
    errors,
    request: {
      enabled: form.enabled,
      subject: form.subject.trim(),
      message: form.message.trim(),
      offer: form.offer === "SPEND_AND_SAVE" ? "AMOUNT_OFF" : form.offer,
      ...(form.offer === "PERCENT_OFF" ? { percentOff: percent } : {}),
      ...(anAmount ? { amountOff: off } : {}),
      ...(form.offer === "FREE_DISH" && form.freeItemId
        ? { freeItemId: form.freeItemId }
        : {}),
      ...(form.offer !== "NONE" && form.offer !== "AMOUNT_OFF" && least
        ? { minimumOrder: least }
        : {}),
      validDays: whole(form.validDays, 1, 365) ? Number(form.validDays) : 14,
      afterCount: Number(form.afterCount),
      remind: form.offer !== "NONE" && form.remind,
      includePast: kind === "WIN_BACK" && form.includePast,
    },
  };
}

/** "15% off", "Free Gulab Jamun": what guests get, for the list. */
export function offerLine(
  email: AutomaticEmailResponse,
  words: OfferWords,
): string {
  const money = (sum: string | undefined) =>
    plain(formatMoney({ amount: sum, currency: words.currency }));
  const least = email.minimumOrder && money(email.minimumOrder);
  switch (email.offer) {
    case "PERCENT_OFF":
      return `${plain(email.percentOff)}% off${least ? ` orders of ${least} or more` : ""}`;
    case "AMOUNT_OFF":
      return least
        ? `Spend ${least}, get ${money(email.amountOff)} off`
        : `${money(email.amountOff)} off`;
    case "FREE_DISH":
      return email.freeItemId
        ? `Free ${words.itemName(email.freeItemId) ?? "item"}${least ? ` on orders of ${least} or more` : ""}`
        : "Free item, not chosen";
    default:
      return "No offer";
  }
}

/** What came back, added up by the backend: "$1,204.50". */
export const salesLine = (email: AutomaticEmailResponse) =>
  email.sales?.length
    ? email.sales.map((one) => formatMoney(one)).join(" + ")
    : "–";

/** What to tell the owner when the backend refuses a campaign. */
export function campaignProblem(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.code === "AUTOMATIC_EMAIL_NEEDS_OFFER")
      return "Choose an offer first.";
    if (error.code === "AUTOMATIC_EMAIL_DISH_NOT_FOUND")
      return "This item isn’t available. Choose another.";
    if (error.code === "AUTOMATIC_EMAIL_INVALID")
      return "Check the days and amounts.";
    if (error.code === "AUTOMATIC_EMAIL_NEEDS_LOCATION")
      return "Add an open location first.";
    if (error.code?.startsWith("MAIL_"))
      return "Couldn’t send. Check your email settings.";
  }
  return problemText(error);
}

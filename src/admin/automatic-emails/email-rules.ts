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
export type Offer = AutomaticEmailResponseOffer;

/** What each email is for, in the order the admin lists them. */
export const emailKinds: readonly {
  kind: Kind;
  /** In the address: /admin/automatic-emails/win-back. */
  slug: string;
  title: string;
  /** Who gets it, for the card: a whole sentence. */
  who: (count: number) => string;
  /** What the number asks, and the numbers to pick from. */
  count?: { label: string; picks?: readonly number[]; hint?: string };
  /** An email without an offer makes sense. */
  mayBeWords: boolean;
}[] = [
  {
    kind: "WIN_BACK",
    slug: "win-back",
    title: "We miss you",
    who: (days) => `Goes to guests ${days} days after their last order.`,
    count: {
      label: "Days since the last order",
      picks: [30, 45, 60, 90],
      hint: "A guest gets it once in 90 days at most.",
    },
    mayBeWords: false,
  },
  {
    kind: "BIRTHDAY",
    slug: "birthday",
    title: "Birthday treat",
    who: (days) =>
      `Goes to guests ${days === 1 ? "a day" : `${days} days`} before their birthday.`,
    count: {
      label: "Days before the birthday",
      hint: "From 1 to 30. Guests add their birthday in their account, and get one treat a year.",
    },
    mayBeWords: false,
  },
  {
    kind: "WELCOME",
    slug: "welcome",
    title: "Welcome",
    who: () => "Goes to guests the day after their first order.",
    mayBeWords: true,
  },
  {
    kind: "THANK_YOU",
    slug: "thank-you",
    title: "Thank you",
    who: (orders) => `Goes to guests after every ${nth(orders)} order.`,
    count: {
      label: "After every how many orders",
      hint: "From 2 to 50. With 5, it goes out after the 5th order, the 10th and so on.",
    },
    mayBeWords: true,
  },
];

export const kindOf = (kind: Kind | undefined) =>
  emailKinds.find((one) => one.kind === kind);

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
  { value: "FREE_DISH", label: "Free dish" },
  { value: "NONE", label: "No offer" },
];

/** The editor's fields, as they are typed. */
export type EmailForm = {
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

export const formOf = (email: AutomaticEmailResponse): EmailForm => ({
  enabled: email.enabled ?? false,
  subject: email.subject ?? "",
  message: email.message ?? "",
  offer: email.offer ?? "NONE",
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

export type FormErrors = Partial<Record<keyof EmailForm, string>>;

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
  form: EmailForm,
): { errors: FormErrors; request?: AutomaticEmailRequest } {
  const errors: FormErrors = {};
  if (!form.subject.trim()) errors.subject = "Enter a subject.";
  if (!form.message.trim()) errors.message = "Write a few words.";
  const percent = form.percentOff.trim();
  const off = form.amountOff.trim();
  const least = form.minimumOrder.trim();
  if (
    form.offer === "PERCENT_OFF" &&
    !(amount.test(percent) && Number(percent) > 0 && Number(percent) <= 100)
  )
    errors.percentOff = "Enter a percentage from 1 to 100.";
  if (form.offer === "AMOUNT_OFF" && !(amount.test(off) && Number(off) > 0))
    errors.amountOff = "Enter an amount, such as 5.00.";
  // While the email is off, the dish can still be chosen later.
  if (form.offer === "FREE_DISH" && form.enabled && !form.freeItemId)
    errors.freeItemId = "Choose the dish.";
  if (form.offer === "NONE" && form.enabled && !kindOf(kind)?.mayBeWords)
    errors.offer = "This email needs an offer.";
  if (
    form.offer !== "NONE" &&
    least &&
    !(amount.test(least) && Number(least) > 0)
  )
    errors.minimumOrder = "Enter an amount, or leave it empty.";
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
      offer: form.offer,
      ...(form.offer === "PERCENT_OFF" ? { percentOff: percent } : {}),
      ...(form.offer === "AMOUNT_OFF" ? { amountOff: off } : {}),
      ...(form.offer === "FREE_DISH" && form.freeItemId
        ? { freeItemId: form.freeItemId }
        : {}),
      ...(form.offer !== "NONE" && least ? { minimumOrder: least } : {}),
      validDays: whole(form.validDays, 1, 365) ? Number(form.validDays) : 14,
      afterCount: Number(form.afterCount),
      remind: form.offer !== "NONE" && form.remind,
      includePast: kind === "WIN_BACK" && form.includePast,
    },
  };
}

/** "15% off", "A free Gulab Jamun": what guests get, for the card. */
export function offerLine(
  email: AutomaticEmailResponse,
  words: {
    currency?: string;
    itemName: (id: string) => string | undefined;
  },
): string {
  const gives =
    email.offer === "PERCENT_OFF"
      ? `${plain(email.percentOff)}% off`
      : email.offer === "AMOUNT_OFF"
        ? `${formatMoney({ amount: email.amountOff, currency: words.currency })} off`
        : email.offer === "FREE_DISH"
          ? email.freeItemId
            ? `A free ${words.itemName(email.freeItemId) ?? "dish"}`
            : "A free dish, not chosen yet"
          : "Words only, no offer";
  const least = email.minimumOrder
    ? ` on orders of ${formatMoney({ amount: email.minimumOrder, currency: words.currency })} or more`
    : "";
  return gives + least;
}

/** What came back, added up by the backend: "$1,204.50". */
export const salesLine = (email: AutomaticEmailResponse) =>
  email.sales?.length
    ? email.sales.map((one) => formatMoney(one)).join(" + ")
    : "–";

/** What to tell the owner when the backend refuses an email. */
export function emailProblem(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.code === "AUTOMATIC_EMAIL_NEEDS_OFFER")
      return "Choose what guests get before you switch this email on.";
    if (error.code === "AUTOMATIC_EMAIL_DISH_NOT_FOUND")
      return "Guests cannot order that dish now. Choose another one.";
    if (error.code === "AUTOMATIC_EMAIL_INVALID")
      return "These days or amounts do not fit together. Check them and try again.";
    if (error.code === "AUTOMATIC_EMAIL_NEEDS_LOCATION")
      return "Open a location first. Every offer shows its postal address.";
    if (error.code?.startsWith("MAIL_"))
      return "The email could not be sent. Check your email account under Settings.";
  }
  return problemText(error);
}

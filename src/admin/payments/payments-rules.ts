import type {
  DisputeResponse,
  FlaggedPaymentResponse,
  PaymentAccountResponse,
  PayoutBankResponse,
  PayoutEntryResponse,
  PayoutResponse,
  Preview,
  RecentRefundResponse,
} from "@/api/generated/model";
import type { ChipTone } from "@/components/admin/chip";

/** The owner's own Stripe Dashboard: payouts and bank details are changed there. */
export const STRIPE_DASHBOARD = "https://dashboard.stripe.com/";

export type AccountState = NonNullable<PaymentAccountResponse["state"]>;

export type AccountWords = {
  chip: string;
  tone: ChipTone;
  /** A heading and what to do next. Nothing when all is well. */
  title?: string;
  next?: string;
  notice?: "info" | "warn" | "bad";
};

/**
 * Where a location's Stripe account stands and what to do next. An active
 * account can still be unable to pay out, which Stripe says separately.
 */
export function accountWords(
  account: PaymentAccountResponse | undefined,
): AccountWords {
  switch (account?.state) {
    case "ACTIVE":
      if (account.payoutsEnabled === false)
        return {
          chip: "Payouts are paused",
          tone: "warn",
          notice: "warn",
          title: "Cards work, but payouts are paused",
          next: "Guests can pay by card. Stripe is holding the money until it has what it asks for below. Finish it in Stripe and payouts start again.",
        };
      return { chip: "Payouts are on", tone: "ok" };
    case "RESTRICTED":
      return {
        chip: "Needs attention",
        tone: "warn",
        notice: "warn",
        title: account.chargesEnabled
          ? "Stripe needs more from you"
          : "Card payments are off until Stripe has more from you",
        next: account.chargesEnabled
          ? "Guests can still pay by card for now. Give Stripe what it asks for below, or it may stop card payments and payouts."
          : "Guests cannot pay by card at this location. Give Stripe what it asks for below to turn card payments back on.",
      };
    case "ONBOARDING":
      return {
        chip: "Set-up not finished",
        tone: "info",
        notice: "info",
        title: "Stripe set-up is not finished",
        next: "Guests cannot pay by card at this location yet. Continue the set-up on Stripe’s pages: it asks who runs the business and which bank gets the money.",
      };
    case "DISCONNECTED":
      return {
        chip: "Disconnected",
        tone: "bad",
        notice: "bad",
        title: "The Stripe account was disconnected",
        next: "Guests cannot pay by card at this location. Connect a Stripe account again to take cards and get payouts.",
      };
    case "NOT_STARTED":
      return {
        chip: "Not set up",
        tone: "plain",
        notice: "info",
        title: "Card payments are not set up",
        next: "Guests cannot pay by card at this location yet. Set up a Stripe account for it: Stripe asks who runs the business and which bank gets the money, and that takes about ten minutes.",
      };
    default:
      return { chip: "Unknown", tone: "plain" };
  }
}

const requirementNames: Record<string, string> = {
  external_account: "A bank account for payouts",
  "tos_acceptance.date": "Accepting Stripe’s terms",
  "tos_acceptance.ip": "Accepting Stripe’s terms",
  "business_profile.url": "The business’s website",
  "business_profile.mcc": "The kind of business",
  "business_profile.product_description": "What the business sells",
  business_type: "The type of business",
  "company.tax_id": "The company’s tax number",
  "company.name": "The company’s legal name",
  "company.phone": "The company’s phone number",
  "company.verification.document": "A document that proves the company",
  "individual.verification.document": "A photo of your identity document",
  "individual.verification.additional_document":
    "A second document that proves your address",
  "individual.id_number": "Your identity number",
  "individual.ssn_last_4":
    "The last four digits of your Social Security number",
  "individual.dob.day": "Your date of birth",
  "individual.dob.month": "Your date of birth",
  "individual.dob.year": "Your date of birth",
  "individual.first_name": "Your name",
  "individual.last_name": "Your name",
  "individual.email": "Your email address",
  "individual.phone": "Your phone number",
};
const requirementStarts: [string, string][] = [
  ["individual.address", "Your home address"],
  ["company.address", "The company’s address"],
  ["company.owners", "Who owns the company"],
  ["company.directors", "The company’s directors"],
  ["company.executives", "The company’s executives"],
  ["owners.", "Details of the company’s owners"],
  ["directors.", "Details of the company’s directors"],
  ["representative.", "Details of the person who represents the company"],
  ["person_", "Details of a person in the company"],
  ["documents.", "A document Stripe asks for"],
];

/**
 * What Stripe still needs, in plain words and without repeats. A name this
 * page does not know is shown as Stripe's own words, never dropped.
 */
export function requirementWords(due: readonly string[] | undefined) {
  const words = (due ?? []).map(
    (name) =>
      requirementNames[name] ??
      requirementStarts.find(([start]) => name.startsWith(start))?.[1] ??
      // Stripe's own name, made readable: "company.registration_number".
      `Stripe asks for: ${name.replaceAll(/[._]/g, " ")}`,
  );
  return [...new Set(words)];
}

/** "Chase ending 6789": never more of the bank than the backend sends. */
export function bankWords(bank: PayoutBankResponse | undefined) {
  if (!bank?.name && !bank?.last4) return undefined;
  if (!bank.last4) return bank.name;
  return `${bank.name ?? "Account"} ending ${bank.last4}`;
}

export const payoutStatus: Record<
  NonNullable<PayoutResponse["status"]>,
  { label: string; tone: ChipTone }
> = {
  PENDING: { label: "Scheduled", tone: "info" },
  IN_TRANSIT: { label: "On its way", tone: "ink" },
  PAID: { label: "Paid", tone: "ok" },
  FAILED: { label: "Failed", tone: "bad" },
  CANCELED: { label: "Cancelled", tone: "warn" },
};
export const payoutStatusOf = (payout: PayoutResponse | undefined) =>
  (payout?.status && payoutStatus[payout.status]) || {
    label: "Other",
    tone: "plain" as ChipTone,
  };

const dayFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
/** A calendar day from the backend, shown as that day wherever the reader is. */
export function dayWords(
  day: string | undefined,
  style: "short" | "long" = "short",
  /** The year is left out for a day of this year. */
  thisYear = new Date().getFullYear(),
) {
  const date = new Date(`${day}T00:00:00Z`);
  if (!day || Number.isNaN(date.getTime())) return "";
  return style === "long"
    ? dayFormat({ weekday: "long", month: "long", day: "numeric" }).format(date)
    : dayFormat({
        month: "short",
        day: "numeric",
        year: date.getUTCFullYear() === thisYear ? undefined : "numeric",
      }).format(date);
}

/** When a payout arrives, or what became of it. */
export function arrivalWords(payout: PayoutResponse | undefined) {
  const day = dayWords(payout?.arrivalDate, "long");
  switch (payout?.status) {
    case "PAID":
      return day ? `Arrived ${day}` : "Arrived";
    case "FAILED":
      return "The bank refused it";
    case "CANCELED":
      return "Cancelled";
    default:
      return day ? `Expected ${day}` : "No date yet";
  }
}

export const entryKind: Record<
  NonNullable<PayoutEntryResponse["kind"]>,
  string
> = {
  SALE: "Card payment",
  REFUND: "Refund",
  DISPUTE: "Dispute",
  FEE: "Fee",
  OTHER: "Other",
};

export const refundStatus: Record<
  NonNullable<RecentRefundResponse["status"]>,
  { label: string; tone: ChipTone }
> = {
  PENDING: { label: "On its way", tone: "info" },
  SUCCEEDED: { label: "Refunded", tone: "ok" },
  FAILED: { label: "Failed", tone: "bad" },
};

/**
 * Why a payment was flagged. The backend writes the reason as a sentence, so
 * it is shown as written; a bare code is put in words.
 */
export function flagWords(flag: FlaggedPaymentResponse) {
  const reason = flag.flagReason?.trim() ?? "";
  if (!reason) return "This payment needs a look.";
  return /^[A-Z0-9_]+$/.test(reason)
    ? `${reason[0]}${reason.slice(1).toLowerCase().replaceAll("_", " ")}.`
    : reason;
}

/**
 * The server's worked example for this location, if it has one: the preview
 * for who pays the fees here, by credit card when there is a choice.
 */
export function exampleFor(
  previews: readonly Preview[] | undefined,
  feePayer: string | undefined,
) {
  const own = (previews ?? []).filter(
    (preview) => preview.feePayer === feePayer,
  );
  return own.find((preview) => preview.card === "CREDIT") ?? own[0];
}

/** How long a flag has waited, in the largest unit that fits. */
export function waitedWords(ageSeconds: number | undefined) {
  if (ageSeconds === undefined || ageSeconds < 0) return "";
  const minutes = Math.floor(ageSeconds / 60);
  if (minutes < 1) return "Flagged just now";
  const count = (n: number, unit: string) =>
    `Waiting ${n} ${unit}${n === 1 ? "" : "s"}`;
  if (minutes < 60) return count(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  return hours < 24
    ? count(hours, "hour")
    : count(Math.floor(hours / 24), "day");
}

/** The longest note the server keeps with a resolved flag. */
export const FLAG_NOTE_MAX = 500;

// Stripe's reason codes for a dispute, as a restaurant would say them.
const disputeReasons: Record<string, string> = {
  bank_cannot_process: "The guest's bank could not process the payment",
  check_returned: "A check was returned",
  credit_not_processed: "The guest says a promised refund never came",
  customer_initiated: "The guest opened it with their bank",
  debit_not_authorized: "The guest says they did not allow this payment",
  duplicate: "The guest says they were charged twice",
  fraudulent: "The guest says they did not make this payment",
  general: "The bank gave no particular reason",
  incorrect_account_details: "The account details were wrong",
  insufficient_funds: "The guest's account did not have the money",
  noncompliant: "The bank says card rules were not followed",
  product_not_received: "The guest says the order never arrived",
  product_unacceptable: "The guest says the order was not as it should be",
  subscription_canceled: "The guest says they had cancelled",
  unrecognized: "The guest does not recognize this payment",
};

/** Why the guest's bank opened a dispute. An unknown code is put in words. */
export function disputeReason(code: string | undefined) {
  const reason = code?.trim() ?? "";
  if (!reason) return "The bank gave no reason";
  return (
    disputeReasons[reason.toLowerCase()] ??
    `${reason[0].toUpperCase()}${reason.slice(1).toLowerCase().replaceAll("_", " ")}`
  );
}

const disputeStates: Record<
  NonNullable<DisputeResponse["status"]>,
  { label: string; tone: ChipTone }
> = {
  NEEDS_RESPONSE: { label: "Needs your answer", tone: "bad" },
  WARNING_NEEDS_RESPONSE: { label: "Early warning: answer it", tone: "bad" },
  UNDER_REVIEW: { label: "The bank is deciding", tone: "info" },
  WARNING_UNDER_REVIEW: { label: "Early warning: bank deciding", tone: "info" },
  WARNING_CLOSED: { label: "Early warning closed", tone: "plain" },
  WON: { label: "Won", tone: "ok" },
  LOST: { label: "Lost", tone: "plain" },
  PREVENTED: { label: "Prevented", tone: "ok" },
};

/** Whether the restaurant still has to answer the bank. */
export const disputeWaits = (dispute: DisputeResponse) =>
  dispute.status === "NEEDS_RESPONSE" ||
  dispute.status === "WARNING_NEEDS_RESPONSE";

/** Where a dispute stands. How it ended wins once it has ended. */
export function disputeState(dispute: DisputeResponse): {
  label: string;
  tone: ChipTone;
} {
  if (dispute.outcome === "WON") return disputeStates.WON;
  if (dispute.outcome === "LOST") return disputeStates.LOST;
  if (dispute.outcome === "CLOSED") return { label: "Closed", tone: "plain" };
  return (
    (dispute.status && disputeStates[dispute.status]) ?? {
      label: "Open",
      tone: "warn",
    }
  );
}

/**
 * The last day to answer a dispute, and how near it is. Nothing once the
 * dispute no longer waits for an answer.
 */
export function answerBy(
  dispute: DisputeResponse,
  timeZone: string | undefined,
  now = Date.now(),
) {
  if (!disputeWaits(dispute)) return undefined;
  const due = new Date(dispute.evidenceDueBy ?? "");
  if (Number.isNaN(due.getTime()))
    return { day: "", left: "Stripe has not said by when", late: false };
  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(due);
  const hours = (due.getTime() - now) / 3_600_000;
  if (hours < 0)
    return { day, left: "The time to answer has passed", late: true };
  const days = Math.floor(hours / 24);
  return {
    day,
    left:
      days >= 2
        ? `${days} days left`
        : days === 1
          ? "1 day left"
          : "Less than a day left",
    late: days < 3,
  };
}

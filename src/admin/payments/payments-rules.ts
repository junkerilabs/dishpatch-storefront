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
          chip: "Payouts paused",
          tone: "warn",
          notice: "warn",
          title: "Stripe paused your payouts",
          next: "Guests can still pay by card. Submit the details below to Stripe to resume payouts.",
        };
      return { chip: "Payouts on", tone: "ok" };
    case "RESTRICTED":
      return {
        chip: "Needs attention",
        tone: "warn",
        notice: "warn",
        title: account.chargesEnabled
          ? "Stripe needs more details"
          : "Card payments are off",
        next: account.chargesEnabled
          ? "Submit the details below to Stripe to keep card payments and payouts on."
          : "Submit the details below to Stripe to turn them back on.",
      };
    case "ONBOARDING":
      return {
        chip: "Setup not finished",
        tone: "info",
        notice: "info",
        title: "Finish Stripe setup",
        next: "Guests can’t pay by card until setup is done.",
      };
    case "DISCONNECTED":
      return {
        chip: "Disconnected",
        tone: "bad",
        notice: "bad",
        title: "Stripe account disconnected",
        next: "Guests can’t pay by card. Connect Stripe again to take cards and get payouts.",
      };
    case "NOT_STARTED":
      return {
        chip: "Not set up",
        tone: "plain",
        notice: "info",
        title: "Set up card payments",
        next: "Guests can’t pay by card yet. Setup takes about 10 minutes. Have your business and bank details ready.",
      };
    default:
      return { chip: "Unknown", tone: "plain" };
  }
}

const requirementNames: Record<string, string> = {
  external_account: "Bank account for payouts",
  "tos_acceptance.date": "Accept Stripe’s terms",
  "tos_acceptance.ip": "Accept Stripe’s terms",
  "business_profile.url": "Business website",
  "business_profile.mcc": "Business category",
  "business_profile.product_description": "Description of what you sell",
  business_type: "Business type",
  "company.tax_id": "Business tax ID",
  "company.name": "Legal business name",
  "company.phone": "Business phone number",
  "company.verification.document": "Business verification document",
  "individual.verification.document": "Photo of your ID",
  "individual.verification.additional_document": "Proof of address",
  "individual.id_number": "Your ID number",
  "individual.ssn_last_4": "Last 4 digits of your Social Security number",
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
  ["company.address", "Business address"],
  ["company.owners", "Business owners"],
  ["company.directors", "Business directors"],
  ["company.executives", "Business executives"],
  ["owners.", "Owner details"],
  ["directors.", "Director details"],
  ["representative.", "Business representative details"],
  ["person_", "Details for a person in the business"],
  ["documents.", "Document requested by Stripe"],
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
      `Other: ${name.replaceAll(/[._]/g, " ")}`,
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
  IN_TRANSIT: { label: "In transit", tone: "ink" },
  PAID: { label: "Paid", tone: "ok" },
  FAILED: { label: "Failed", tone: "bad" },
  CANCELED: { label: "Canceled", tone: "warn" },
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
      return "Rejected by bank";
    case "CANCELED":
      return "Canceled";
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
  PENDING: { label: "Pending", tone: "info" },
  SUCCEEDED: { label: "Refunded", tone: "ok" },
  FAILED: { label: "Failed", tone: "bad" },
};

/**
 * Why a payment was flagged. The backend writes the reason as a sentence, so
 * it is shown as written; a bare code is put in words.
 */
export function flagWords(flag: FlaggedPaymentResponse) {
  const reason = flag.flagReason?.trim() ?? "";
  if (!reason) return "This payment needs review.";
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
  bank_cannot_process: "The bank couldn’t process the payment",
  check_returned: "A check was returned",
  credit_not_processed: "Guest says a refund never came",
  customer_initiated: "Guest disputed it with their bank",
  debit_not_authorized: "Guest says they didn’t authorize this payment",
  duplicate: "Guest says they were charged twice",
  fraudulent: "Guest says they didn’t make this payment",
  general: "No reason given",
  incorrect_account_details: "Wrong account details",
  insufficient_funds: "Not enough money in guest’s account",
  noncompliant: "Bank says card rules weren’t followed",
  product_not_received: "Guest says the order never arrived",
  product_unacceptable: "Guest says the order was wrong",
  subscription_canceled: "Guest says they canceled",
  unrecognized: "Guest doesn’t recognize this payment",
};

/** Why the guest's bank opened a dispute. An unknown code is put in words. */
export function disputeReason(code: string | undefined) {
  const reason = code?.trim() ?? "";
  if (!reason) return "No reason given";
  return (
    disputeReasons[reason.toLowerCase()] ??
    `${reason[0].toUpperCase()}${reason.slice(1).toLowerCase().replaceAll("_", " ")}`
  );
}

const disputeStates: Record<
  NonNullable<DisputeResponse["status"]>,
  { label: string; tone: ChipTone }
> = {
  NEEDS_RESPONSE: { label: "Needs response", tone: "bad" },
  WARNING_NEEDS_RESPONSE: {
    label: "Early warning: needs response",
    tone: "bad",
  },
  UNDER_REVIEW: { label: "Under review", tone: "info" },
  WARNING_UNDER_REVIEW: { label: "Early warning: under review", tone: "info" },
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
    return { day: "", left: "See date in Stripe", late: false };
  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(due);
  const hours = (due.getTime() - now) / 3_600_000;
  if (hours < 0) return { day, left: "Deadline passed", late: true };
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

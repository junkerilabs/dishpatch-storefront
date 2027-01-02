import type {
  AuditEventResponse,
  BillingState,
  OwnerFeeResponse,
  Preview,
  ProfileResponse,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { platformName } from "@/lib/platform";
import { rateToPercent } from "@/lib/rate";
import { atLeast, operatorOf, printersOnly, type Role } from "../permissions";

// The words and rules of the Settings screen. What each role may do follows
// the backend: managers and owners set a location's order emails and read
// its plan, add its printers and set its kitchen up; only an owner reads the fees and the
// activity log.

export type SettingsTabId =
  | "location"
  | "delivery"
  | "printers"
  | "stations"
  | "devices"
  | "tables"
  | "ways-to-pay"
  | "emails"
  | "fees"
  | "plan"
  | "team"
  | "security";

export type SettingsTab = {
  id: SettingsTabId;
  label: string;
  /** The lowest role that sees it. */
  needs: Role;
};

/** The parts of Settings, in the order of their tabs. */
export const settingsTabs: readonly SettingsTab[] = [
  { id: "location", label: "Locations", needs: "MANAGER" },
  { id: "delivery", label: "Delivery zones", needs: "MANAGER" },
  { id: "printers", label: "Printers", needs: "MANAGER" },
  { id: "stations", label: "Stations", needs: "MANAGER" },
  { id: "devices", label: "Devices", needs: "MANAGER" },
  { id: "tables", label: "Floor plan", needs: "MANAGER" },
  { id: "ways-to-pay", label: "Payment methods", needs: "MANAGER" },
  { id: "emails", label: "Emails", needs: "MANAGER" },
  { id: "fees", label: "Taxes and fees", needs: "MANAGER" },
  { id: "plan", label: "Subscriptions", needs: "MANAGER" },
  { id: "team", label: "Team", needs: "MANAGER" },
  { id: "security", label: "Security", needs: "MANAGER" },
];

/**
 * People, their roles and their sign-in are closed to operators (DS-106), and
 * so are the kitchen's setup and the ways to pay: the backend refuses them.
 */
const notForOperators: readonly SettingsTabId[] = [
  "stations",
  "devices",
  "tables",
  "ways-to-pay",
  "team",
  "security",
];

export function settingsTabsFor(profile: ProfileResponse | undefined) {
  const operator = operatorOf(profile) !== undefined;
  const printers = printersOnly(profile);
  return settingsTabs.filter(
    (tab) =>
      atLeast(profile, tab.needs) &&
      !(operator && notForOperators.includes(tab.id)) &&
      (!printers || tab.id === "printers"),
  );
}

/** The tab an address names, or the person's first. */
export function chosenTab(
  tabs: readonly SettingsTab[],
  asked: string | undefined,
): SettingsTab | undefined {
  return tabs.find((tab) => tab.id === asked) ?? tabs[0];
}

type FeePayer = NonNullable<OwnerFeeResponse["feePayer"]>;

/** Who pays the fees on a card order, said the way an owner would. */
export function feePayerWords(payer: string | undefined) {
  switch (payer as FeePayer | undefined) {
    case "RESTAURANT":
      return {
        title: "Restaurant pays the fees",
        text: `The ${platformName} fee and the card processing fee are taken from your payout.`,
      };
    case "CUSTOMER_PLATFORM_FEE":
      return {
        title: "Guests pay a service fee",
        text: `The service fee covers the ${platformName} fee. The card processing fee is taken from your payout.`,
      };
    case "CUSTOMER_SERVICE_FEE_AND_SURCHARGE":
      return {
        title: "Guests pay a service fee and a credit card surcharge",
        text: "All card orders have a service fee. Credit card orders also have a surcharge. Debit and prepaid cards are never surcharged.",
      };
    default:
      return {
        title: "Other",
        text: `Contact ${platformName} support for details.`,
      };
  }
}

/** "0.08875" is "8.875%". A rate is a fraction of one, as the backend sends it. */
export function percent(rate: string | undefined) {
  if (!rate || !/^\d+(\.\d+)?$/.test(rate)) return undefined;
  return `${rateToPercent(rate)}%`;
}

export const cardWords = (card: Preview["card"]) =>
  card === "CREDIT"
    ? "Credit card"
    : card === "DEBIT"
      ? "Debit card"
      : card === "PREPAID"
        ? "Prepaid card"
        : "Other card";

type PlanState = NonNullable<BillingState["state"]>;
const planStates: Record<
  PlanState,
  { label: string; tone: "ok" | "warn" | "bad" | "info" | "plain" }
> = {
  NONE: { label: "No plan yet", tone: "plain" },
  FREE: { label: "Free", tone: "ok" },
  TRIAL: { label: "Trial", tone: "info" },
  TRIAL_ENDING: { label: "Trial ending", tone: "warn" },
  TRIAL_EXPIRED: { label: "Trial ended", tone: "bad" },
  ACTIVE: { label: "Active", tone: "ok" },
  RENEWAL_DUE: { label: "Renewal due", tone: "warn" },
  PAST_DUE: { label: "Payment overdue", tone: "bad" },
  PAUSED: { label: "Paused", tone: "warn" },
  CANCELED: { label: "Canceled", tone: "bad" },
};

/** A plan's state as a tag, with the days left where the backend counts them. */
export function planWords(
  state: Pick<BillingState, "state" | "daysLeft"> | undefined,
) {
  const known = planStates[state?.state as PlanState];
  const days = state?.daysLeft;
  const left =
    days === undefined || days === null
      ? undefined
      : days <= 0
        ? "Ends today"
        : `${days} day${days === 1 ? "" : "s"} left`;
  return {
    label: known?.label ?? "Other",
    tone: known?.tone ?? ("plain" as const),
    left,
  };
}

/** What a restaurant pays for beside its plan (KAN-412). */
export const extraNames: Record<string, string> = {
  CUSTOMER_APP: "Guest app",
  TILL: "POS",
  KITCHEN_SCREEN: "KDS",
};

// The activity log. The backend names each action in capitals with
// underscores. The ones a restaurant meets most are written out; any other
// reads as its own words, lower case.
const actions: Record<string, string> = {
  SIGN_IN_SUCCEEDED: "Signed in",
  SIGN_IN_FAILED: "Failed sign-in: wrong password",
  SIGN_IN_WHILE_LOCKED: "Failed sign-in: account locked",
  SIGN_IN_WHILE_DISABLED: "Failed sign-in: account disabled",
  ACCOUNT_LOCKED: "Account locked after too many wrong passwords",
  REFRESH_TOKEN_REUSED: "Session ended for security",
  ACCESS_DENIED: "Blocked: role doesn’t allow it",
  PASSWORD_CHANGED: "Changed their password",
  EMAIL_CHANGED: "Changed their email address",
  EMAIL_VERIFIED: "Confirmed their email address",
  SECOND_FACTOR_TURNED_ON: "Turned on two-step verification",
  SECOND_FACTOR_TURNED_OFF: "Turned off two-step verification",
  SECOND_FACTOR_RESET: "Reset two-step verification for a team member",
  SECOND_FACTOR_RECOVERY_CODES_REPLACED: "Generated new recovery codes",
  SECOND_FACTOR_RECOVERY_CODE_USED: "Used a recovery code",
  STAFF_SECOND_FACTOR_REQUIRED: "Required two-step verification for everyone",
  STAFF_SECOND_FACTOR_MADE_OPTIONAL: "Made two-step verification optional",
  USER_INVITED: "Invited a team member",
  EMPLOYEE_ADDED: "Added an employee",
  STAFF_PIN_CHOSEN: "Set their POS PIN",
  STAFF_PIN_SET: "Changed a team member’s POS PIN",
  USER_INVITATION_RESENT: "Resent an invitation",
  USER_INVITATION_REVOKED: "Canceled an invitation",
  USER_DISABLED: "Disabled an account",
  USER_ENABLED: "Enabled an account",
  ROLE_GRANTED: "Added a role",
  ROLE_REVOKED: "Removed a role",
  LOCATION_ASSIGNED: "Added a team member to a location",
  LOCATION_UNASSIGNED: "Removed a team member from a location",
  LOCATION_CREATED: "Created a location",
  LOCATION_UPDATED: "Updated location details",
  LOCATION_ARCHIVED: "Deactivated a location",
  LOCATION_RESTORED: "Reactivated a location",
  LOCATION_HOURS_CHANGED: "Updated business hours",
  LOCATION_CLOSED_EARLY: "Paused orders",
  LOCATION_REOPENED: "Resumed orders",
  LOCATION_FEE_PAYER_CHANGED: "Changed who pays card fees",
  LOCATION_SURCHARGE_GAP_ACKNOWLEDGED:
    "Accepted the credit card surcharge notice",
  LOCATION_BILLING_CHANGED: "Changed a subscription",
  EXTRA_CHANGED: "Changed add-ons",
  ORDER_EMAIL_SETTINGS_CHANGED: "Updated order emails",
  MAIL_SETTINGS_SAVED: "Connected an email account",
  MAIL_SETTINGS_REMOVED: "Removed the email account",
  ORDER_TIME_CHANGED: "Changed an order’s time",
  ORDER_REPRINT_REQUESTED: "Reprinted an order",
  MENU_PRICE_CHANGED: "Changed a menu price",
  REFUND_REQUESTED: "Requested a refund",
  REFUND_SUCCEEDED: "Refund completed",
  REFUND_FAILED: "Refund failed",
  REFUND_OWNER_OVERRIDE: "Approved a refund above the manager’s limit",
  PAYMENT_FLAGGED: "Payment flagged",
  PAYMENT_FLAG_RESOLVED: "Resolved a flagged payment",
  PAYMENT_DISPUTED: "Payment disputed by a guest",
  PAYMENT_ONBOARDING_STARTED: "Started card payment setup",
  PAYMENT_ACCOUNT_CONNECTED: "Connected a Stripe account",
  PAYMENT_ACCOUNT_DISCONNECTED: "Disconnected a Stripe account",
  PRINTER_ADDED: "Added a printer",
  PRINTER_REMOVED: "Removed a printer",
  PRINTER_CLAIMED: "Set up a printer",
  PRINTER_CLAIM_FAILED: "Entered a wrong printer code",
  PRINTER_CLAIM_CODE_REQUESTED: "Requested a new printer code",
  PRINTER_LOGIN_ISSUED: "Generated a printer login",
  PRINTER_TEST_REQUESTED: "Printed a test page",
  PRINTER_SETTINGS_CHANGED: "Updated print settings",
  KITCHEN_SETUP_CHANGED: "Updated stations or ticket timers",
  DEVICE_PAIRED: "Added a device",
  DEVICE_UNPAIRED: "Forgot a device",
  PROGRAM_ACCESS_TURNED_ON: "Turned chat agents on",
  PROGRAM_ACCESS_TURNED_OFF: "Turned chat agents off",
  PROGRAM_CONNECTED: "Connected a chat agent",
  PROGRAM_DISCONNECTED: "Disconnected a chat agent",
  SITE_DESIGN_PUBLISHED: "Published the home page",
  SITE_LOOK_CHANGED: "Updated the site design",
  DESIGN_REQUEST_SENT: "Requested a design change",
  TENANT_BRANDING_CHANGED: "Updated branding",
  TENANT_LOGO_CHANGED: "Changed the logo",
  CUSTOMERS_EXPORTED: "Exported the guest list",
  COUPON_CREATED: "Added a promo code",
  COUPON_CHANGED: "Changed a promo code",
  COUPON_ARCHIVED: "Archived a promo code",
  AUTOMATIC_EMAIL_CHANGED: "Changed an automated campaign",
  AUTOMATIC_EMAIL_SWITCHED_ON: "Switched an automated campaign on",
  AUTOMATIC_EMAIL_SWITCHED_OFF: "Switched an automated campaign off",
  DELIVERY_ZONE_CREATED: "Added a delivery zone",
  DELIVERY_ZONE_UPDATED: "Changed a delivery zone",
  DELIVERY_ZONE_DELETED: "Removed a delivery zone",
  ANNOUNCEMENT_CREATED: "Added an announcement",
  ANNOUNCEMENT_UPDATED: "Changed an announcement",
  ANNOUNCEMENT_DELETED: "Removed an announcement",
};

/** What happened, in plain words. */
export function actionWords(action: string | undefined) {
  if (!action) return "Other";
  const known = actions[action];
  if (known) return known;
  const words = action.toLowerCase().replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** How it ended. Only what did not go through is marked. */
export function outcomeWords(outcome: AuditEventResponse["outcome"]) {
  switch (outcome) {
    case "SUCCESS":
      return { label: "Done", tone: "plain" as const };
    case "FAILURE":
      return { label: "Failed", tone: "warn" as const };
    case "DENIED":
      return { label: "Refused", tone: "bad" as const };
    default:
      return { label: "Other", tone: "plain" as const };
  }
}

/** Who did it: a person of the restaurant by name, or Dishpatch's own staff. */
export function actorWords(
  event: Pick<AuditEventResponse, "actorId" | "actorType">,
  names: ReadonlyMap<string, string>,
) {
  if (event.actorType === "OPERATOR") return platformName;
  if (!event.actorId) return "Not signed in";
  return names.get(event.actorId) ?? "Former team member";
}

/**
 * Why a till PIN was refused. The backend does not say whether it is easy to
 * guess or someone else's, so neither does this.
 */
export const pinProblem = (error: unknown) =>
  !(error instanceof ApiProblem)
    ? undefined
    : error.code === "PIN_NOT_ACCEPTED"
      ? "That PIN can’t be used. Choose a different one."
      : error.code === "VALIDATION_FAILED"
        ? "Use 4 to 6 digits."
        : undefined;

/** Why a new password was refused, in plain words, and under which field. */
export function passwordProblem(
  error: unknown,
): { field: "current" | "new"; text: string } | undefined {
  if (!(error instanceof ApiProblem)) return undefined;
  if (error.code === "CURRENT_PASSWORD_INCORRECT")
    return {
      field: "current",
      text: "Incorrect password.",
    };
  if (error.code === "PASSWORD_TOO_SHORT")
    return {
      field: "new",
      text: "Use at least 8 characters.",
    };
  if (error.code === "PASSWORD_TOO_LONG")
    return { field: "new", text: "Use a shorter password." };
  if (error.code === "PASSWORD_COMPROMISED")
    return {
      field: "new",
      text: "This password was found in a data leak. Choose a different one.",
    };
  if (error.code === "VALIDATION_FAILED")
    return {
      field: "new",
      text: error.errors[0]?.message ?? "Choose a different password.",
    };
  return undefined;
}

/** Why the backend refused something about the code app, in plain words. */
export function codeAppProblem(error: unknown): string | undefined {
  if (!(error instanceof ApiProblem)) return undefined;
  switch (error.code) {
    case "CURRENT_PASSWORD_INCORRECT":
      return "Incorrect password.";
    case "INVALID_SECOND_FACTOR_CODE":
      return "Incorrect or used code. Wait for a new code and try again.";
    // The restaurant's owner turned this on while the page was open.
    case "SECOND_FACTOR_REQUIRED_BY_RESTAURANT":
      return "Your restaurant requires two-step verification.";
    default:
      return undefined;
  }
}

/** The key in groups of four, as code apps show it, to type it by hand. */
export const groupedKey = (key: string) =>
  key.match(/.{1,4}/g)?.join(" ") ?? key;

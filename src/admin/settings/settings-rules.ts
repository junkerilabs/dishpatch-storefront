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
  { id: "location", label: "Location and hours", needs: "MANAGER" },
  { id: "delivery", label: "Delivery zones", needs: "MANAGER" },
  { id: "printers", label: "Printers", needs: "MANAGER" },
  { id: "stations", label: "Stations", needs: "MANAGER" },
  { id: "devices", label: "Devices", needs: "MANAGER" },
  { id: "tables", label: "Tables", needs: "MANAGER" },
  { id: "ways-to-pay", label: "Ways to pay", needs: "MANAGER" },
  { id: "emails", label: "Order emails", needs: "MANAGER" },
  { id: "fees", label: "Fees and tax", needs: "MANAGER" },
  { id: "plan", label: "Plan", needs: "MANAGER" },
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
        title: "The restaurant pays the fees",
        text: `Guests pay the menu prices, tax and any delivery fee. The ${platformName} fee and the card processing fee come out of what the restaurant receives.`,
      };
    case "CUSTOMER_PLATFORM_FEE":
      return {
        title: "Guests pay a service fee",
        text: `Each card order has a service fee line that covers the ${platformName} fee. The card processing fee comes out of what the restaurant receives.`,
      };
    case "CUSTOMER_SERVICE_FEE_AND_SURCHARGE":
      return {
        title: "Guests pay a service fee and a credit card surcharge",
        text: "Each card order has a service fee line, and an order paid by credit card has a surcharge line. Debit and prepaid cards are never surcharged.",
      };
    default:
      return {
        title: "Other",
        text: `This version of the admin does not know this setting. Ask ${platformName} what it means.`,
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
  CANCELED: { label: "Cancelled", tone: "bad" },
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
        ? "ends today"
        : `${days} day${days === 1 ? "" : "s"} left`;
  return {
    label: known?.label ?? "Other",
    tone: known?.tone ?? ("plain" as const),
    left,
  };
}

/** What a restaurant pays for beside its plan (KAN-412). */
export const extraNames: Record<string, string> = {
  CUSTOMER_APP: "Your own app",
  TILL: "Till",
  KITCHEN_SCREEN: "Kitchen screen",
};

// The activity log. The backend names each action in capitals with
// underscores. The ones a restaurant meets most are written out; any other
// reads as its own words, lower case.
const actions: Record<string, string> = {
  SIGN_IN_SUCCEEDED: "Signed in",
  SIGN_IN_FAILED: "Tried to sign in with a wrong password",
  SIGN_IN_WHILE_LOCKED: "Tried to sign in while locked out",
  SIGN_IN_WHILE_DISABLED: "Tried to sign in to a disabled account",
  ACCOUNT_LOCKED: "Account locked after too many wrong passwords",
  REFRESH_TOKEN_REUSED: "A session was ended because it looked copied",
  ACCESS_DENIED: "Tried something their role does not allow",
  PASSWORD_CHANGED: "Changed their password",
  EMAIL_CHANGED: "Changed their email address",
  EMAIL_VERIFIED: "Confirmed their email address",
  SECOND_FACTOR_TURNED_ON: "Turned on their sign-in code app",
  SECOND_FACTOR_TURNED_OFF: "Turned off their sign-in code app",
  SECOND_FACTOR_RESET: "Reset a person’s sign-in code app",
  SECOND_FACTOR_RECOVERY_CODES_REPLACED: "Made new recovery codes",
  SECOND_FACTOR_RECOVERY_CODE_USED: "Used a recovery code",
  STAFF_SECOND_FACTOR_REQUIRED: "Made a sign-in code required for everyone",
  STAFF_SECOND_FACTOR_MADE_OPTIONAL: "Made the sign-in code optional again",
  USER_INVITED: "Invited a person",
  EMPLOYEE_ADDED: "Added an employee",
  STAFF_PIN_CHOSEN: "Chose their PIN for the tills",
  STAFF_PIN_SET: "Changed a person’s PIN for the tills",
  USER_INVITATION_RESENT: "Sent an invitation again",
  USER_INVITATION_REVOKED: "Withdrew an invitation",
  USER_DISABLED: "Disabled a person’s account",
  USER_ENABLED: "Enabled a person’s account",
  ROLE_GRANTED: "Gave a person a role",
  ROLE_REVOKED: "Took a role from a person",
  LOCATION_ASSIGNED: "Gave a person a location",
  LOCATION_UNASSIGNED: "Took a location from a person",
  LOCATION_CREATED: "Opened a location",
  LOCATION_UPDATED: "Changed a location’s details",
  LOCATION_ARCHIVED: "Archived a location",
  LOCATION_RESTORED: "Brought a location back",
  LOCATION_HOURS_CHANGED: "Changed opening hours",
  LOCATION_CLOSED_EARLY: "Paused online orders",
  LOCATION_REOPENED: "Opened online orders again",
  LOCATION_FEE_PAYER_CHANGED: "Changed who pays the fees",
  LOCATION_SURCHARGE_GAP_ACKNOWLEDGED:
    "Accepted the credit card surcharge notice",
  LOCATION_BILLING_CHANGED: "Changed a location’s plan",
  EXTRA_CHANGED: "Changed what the restaurant pays for beside its plan",
  ORDER_EMAIL_SETTINGS_CHANGED: "Changed which order emails are sent",
  MAIL_SETTINGS_SAVED: "Set up the restaurant’s own email account",
  MAIL_SETTINGS_REMOVED: "Removed the restaurant’s own email account",
  ORDER_TIME_CHANGED: "Changed an order’s time",
  ORDER_REPRINT_REQUESTED: "Printed an order again",
  MENU_PRICE_CHANGED: "Changed a menu price",
  REFUND_REQUESTED: "Asked for a refund",
  REFUND_SUCCEEDED: "A refund went through",
  REFUND_FAILED: "A refund failed",
  REFUND_OWNER_OVERRIDE: "Approved a refund above the manager’s limit",
  PAYMENT_FLAGGED: "A payment was flagged",
  PAYMENT_FLAG_RESOLVED: "Resolved a flagged payment",
  PAYMENT_DISPUTED: "A guest disputed a payment",
  PAYMENT_ONBOARDING_STARTED: "Started setting up card payments",
  PAYMENT_ACCOUNT_CONNECTED: "Connected a Stripe account",
  PAYMENT_ACCOUNT_DISCONNECTED: "A Stripe account was disconnected",
  PRINTER_ADDED: "Added a printer",
  PRINTER_REMOVED: "Removed a printer",
  PRINTER_CLAIMED: "Set up a printer with the code it printed",
  PRINTER_CLAIM_FAILED: "Typed a printer code that was not accepted",
  PRINTER_CLAIM_CODE_REQUESTED: "Had a printer print a new code",
  PRINTER_LOGIN_ISSUED: "Gave a printer a new login",
  PRINTER_TEST_REQUESTED: "Printed a test page",
  PRINTER_SETTINGS_CHANGED: "Changed the print settings",
  KITCHEN_SETUP_CHANGED: "Changed the kitchen’s stations or late times",
  DEVICE_PAIRED: "Paired a till or a kitchen screen",
  DEVICE_UNPAIRED: "Unpaired a till or a kitchen screen",
  PROGRAM_ACCESS_TURNED_ON: "Turned chat agents on",
  PROGRAM_ACCESS_TURNED_OFF: "Turned chat agents off",
  PROGRAM_CONNECTED: "Connected a chat agent",
  PROGRAM_DISCONNECTED: "Disconnected a chat agent",
  SITE_DESIGN_PUBLISHED: "Published the home page",
  SITE_LOOK_CHANGED: "Changed the site’s look",
  DESIGN_REQUEST_SENT: `Asked ${platformName} for a design change`,
  TENANT_BRANDING_CHANGED: "Changed the brand",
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
  if (!event.actorId) return "Nobody signed in";
  return names.get(event.actorId) ?? "Someone no longer on the team";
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
      text: "That is not your current password.",
    };
  if (error.code === "PASSWORD_TOO_SHORT")
    return {
      field: "new",
      text: "That password is too short. Use at least 8 characters.",
    };
  if (error.code === "PASSWORD_TOO_LONG")
    return { field: "new", text: "That password is too long." };
  if (error.code === "PASSWORD_COMPROMISED")
    return {
      field: "new",
      text: "That password has appeared in a known leak, so it is not safe. Choose another.",
    };
  if (error.code === "VALIDATION_FAILED")
    return {
      field: "new",
      text: error.errors[0]?.message ?? "That password was not accepted.",
    };
  return undefined;
}

/** Why the backend refused something about the code app, in plain words. */
export function codeAppProblem(error: unknown): string | undefined {
  if (!(error instanceof ApiProblem)) return undefined;
  switch (error.code) {
    case "CURRENT_PASSWORD_INCORRECT":
      return "That is not your current password.";
    case "INVALID_SECOND_FACTOR_CODE":
      return "That code is not right, or it was used before. Wait for a new code and try again.";
    // The restaurant's owner turned this on while the page was open.
    case "SECOND_FACTOR_REQUIRED_BY_RESTAURANT":
      return "Your restaurant now asks everyone for a code, so this stays on.";
    default:
      return undefined;
  }
}

/** The key in groups of four, as code apps show it, to type it by hand. */
export const groupedKey = (key: string) =>
  key.match(/.{1,4}/g)?.join(" ") ?? key;

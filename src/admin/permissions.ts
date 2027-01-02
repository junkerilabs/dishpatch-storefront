import type {
  OperatorVisitResponseRole,
  ProfileResponse,
} from "@/api/generated/model";

// Who sees what in the admin. This is the one place the rules live. They
// follow the backend's docs/security/permissions.md: roles form a ladder, an
// owner holds every right of a manager and a manager every right of staff.
// The backend enforces the same rules, so this only decides what to show: a
// refusal from the server is still handled on every screen.

export type Role = "STAFF" | "MANAGER" | "OWNER";
const rank: Record<Role, number> = { STAFF: 1, MANAGER: 2, OWNER: 3 };

/** The person's highest staff role, or none for a guest's account. */
export function roleOf(profile: ProfileResponse | undefined): Role | undefined {
  let best: Role | undefined;
  for (const role of profile?.roles ?? [])
    if (role in rank && (!best || rank[role as Role] > rank[best]))
      best = role as Role;
  return best;
}

export const roleNames: Record<Role, string> = {
  STAFF: "Staff",
  MANAGER: "Manager",
  OWNER: "Owner",
};

export function atLeast(profile: ProfileResponse | undefined, role: Role) {
  const own = roleOf(profile);
  return own !== undefined && rank[own] >= rank[role];
}

export type SectionId =
  | "dashboard"
  | "orders"
  | "menu"
  | "customers"
  | "promos"
  | "gift-cards"
  | "reviews"
  | "reports"
  | "timeSheets"
  | "payments"
  | "website"
  | "settings"
  | "activity"
  | "account";

export type Section = {
  id: SectionId;
  label: string;
  /** Under /admin. The dashboard is /admin itself. */
  path: string;
  group: "Today" | "Menu" | "Guests" | "Business" | "Setup";
  /** The lowest role that sees it. */
  needs: Role;
  /** Only this role has it in the sidebar. */
  listedFor?: Role;
  /** Whether the screen can show every location at once. */
  allLocations: boolean;
  /** On the phone's bottom bar, under this shorter name. */
  tab?: string;
};

/**
 * Every screen of the admin, in the sidebar's order.
 * Staff: orders and what goes with them. Managers: also the menu, guests,
 * numbers and settings. Owners: everything, with money, the website and the
 * activity log.
 */
export const sections: readonly Section[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    path: "",
    group: "Today",
    needs: "MANAGER",
    allLocations: true,
    tab: "Home",
  },
  {
    id: "orders",
    label: "Orders",
    path: "/orders",
    group: "Today",
    needs: "STAFF",
    allLocations: true,
    tab: "Orders",
  },
  {
    id: "menu",
    label: "Menu",
    path: "/menu",
    group: "Menu",
    needs: "MANAGER",
    allLocations: false,
    tab: "Menu",
  },
  {
    id: "customers",
    label: "Customers",
    path: "/customers",
    group: "Guests",
    needs: "MANAGER",
    allLocations: true,
  },
  {
    id: "promos",
    label: "Rewards and promos",
    path: "/promos",
    group: "Guests",
    needs: "MANAGER",
    allLocations: true,
  },
  {
    id: "gift-cards",
    label: "Gift cards",
    path: "/gift-cards",
    group: "Guests",
    // A manager finds, blocks and replaces them; selling is the owner's.
    needs: "MANAGER",
    allLocations: true,
  },
  {
    id: "reviews",
    label: "Reviews",
    path: "/reviews",
    group: "Guests",
    needs: "MANAGER",
    allLocations: true,
    tab: "Reviews",
  },
  {
    id: "reports",
    label: "Reports",
    path: "/reports",
    group: "Business",
    needs: "MANAGER",
    allLocations: true,
  },
  {
    // People's hours are for the managers of their own location.
    id: "timeSheets",
    label: "Time sheets",
    path: "/time-sheets",
    group: "Business",
    needs: "MANAGER",
    allLocations: false,
  },
  {
    id: "payments",
    label: "Payments",
    path: "/payments",
    group: "Business",
    // A manager sees refunds and flagged payments; payouts are the owner's.
    needs: "MANAGER",
    allLocations: false,
  },
  {
    id: "website",
    label: "Website",
    path: "/website",
    group: "Setup",
    // A manager changes pop-ups and the bar; the brand is the owner's.
    needs: "MANAGER",
    allLocations: true,
  },
  {
    id: "settings",
    label: "Settings",
    path: "/settings",
    group: "Setup",
    needs: "MANAGER",
    allLocations: false,
  },
  {
    id: "activity",
    label: "Activity log",
    path: "/activity",
    group: "Setup",
    needs: "OWNER",
    allLocations: true,
  },
  {
    // A person's own password, code app and devices. Managers and owners
    // have them under Settings, Security, which staff do not see.
    id: "account",
    label: "Your sign-in",
    path: "/account",
    group: "Setup",
    needs: "STAFF",
    listedFor: "STAFF",
    allLocations: true,
  },
];

/** The screens this person sees, in order. */
export function sectionsFor(profile: ProfileResponse | undefined) {
  return sections.filter(
    (section) =>
      atLeast(profile, section.needs) &&
      (!section.listedFor || section.listedFor === roleOf(profile)) &&
      !closedToOperator(profile, `/admin${section.path}`),
  );
}

// A Heyord operator working inside the restaurant from the console
// (DS-106). The backend gives their token the owner's role and then lets
// through only what `OperatorAccessRules` lists, so here they count as an
// owner, less the screens that list leaves out for every operator: people's
// hours, the activity log, the team and sign-in settings, and opening a location.
// Payouts and the payment account are open to them (KAN-409): only
// connecting a Stripe account the restaurant already has stays the owner's.
// That is an administrator. Support and billing operators open one screen, a
// location's printers, because every operator may set printers up (KAN-408).

export type OperatorRole = OperatorVisitResponseRole;

/** The operator's role, when the person is an operator and not staff. */
export function operatorOf(
  profile: ProfileResponse | undefined,
): OperatorRole | undefined {
  return (profile as { operator?: OperatorRole } | undefined)?.operator;
}

export const operatorRoleNames: Record<OperatorRole, string> = {
  SUPPORT: "Support",
  BILLING: "Billing",
  ADMIN: "Administrator",
};

/** How much of the admin each operator role opens. */
const operatorOpens: Record<OperatorRole, "everything" | "printers"> = {
  SUPPORT: "printers",
  BILLING: "printers",
  ADMIN: "everything",
};

/** A role this build does not know opens nothing. */
export const operatorMayUseAdmin = (role: OperatorRole) =>
  Object.hasOwn(operatorOpens, role);

/**
 * Whether the person is an operator who gets the printers and nothing else:
 * the backend refuses them what every other screen asks for.
 */
export function printersOnly(profile: ProfileResponse | undefined) {
  const role = operatorOf(profile);
  return role !== undefined && operatorOpens[role] !== "everything";
}

/** The printers are a part of Settings, and the only part these operators see. */
const printersAddress = /^\/admin\/settings\/?$/;

const closedToOperators = [
  /^\/admin\/time-sheets(\/|$)/,
  /^\/admin\/account(\/|$)/,
  /^\/admin\/activity(\/|$)/,
  /^\/admin\/connect(\/|$)/,
  // Cards are money that guests paid, so the backend keeps operators out.
  /^\/admin\/gift-cards(\/|$)/,
  /^\/admin\/settings\/team(\/|$)/,
  /^\/admin\/settings\/locations\/new(\/|$)/,
];

/** Whether the address is a screen this operator may not use. */
export function closedToOperator(
  profile: ProfileResponse | undefined,
  pathname: string,
) {
  if (printersOnly(profile)) return !printersAddress.test(pathname);
  return (
    operatorOf(profile) !== undefined &&
    closedToOperators.some((closed) => closed.test(pathname))
  );
}

/** Which screen an address under /admin belongs to. */
export function sectionAt(pathname: string): Section | undefined {
  const rest = pathname.replace(/^\/admin/, "").replace(/\/$/, "");
  return [...sections]
    .sort((a, b) => b.path.length - a.path.length)
    .find(
      (section) =>
        rest === section.path ||
        (section.path !== "" && rest.startsWith(`${section.path}/`)),
    );
}

/** Where a person lands after signing in: the first screen that is theirs. */
export function homeFor(profile: ProfileResponse | undefined) {
  return `/admin${sectionsFor(profile)[0]?.path ?? ""}`;
}

/**
 * Whether the person works at the restaurant. The backend keeps these from
 * every operator, whatever they may do besides, so their window does not
 * offer them: accepting the surcharge notice, archiving a location, asking
 * for a design, adding a review, flagged payments, points that wait for a
 * manager, and what a guest's account says about its sign-in.
 */
export const worksHere = (profile: ProfileResponse | undefined) =>
  roleOf(profile) !== undefined && !operatorOf(profile);

/**
 * Only an owner opens a new location or changes the restaurant's branding.
 * Connecting a Stripe account the restaurant already has takes the owner's
 * own Stripe sign-in, so no operator does it either.
 */
export const ownerOnly = {
  connectExistingAccount: (profile: ProfileResponse | undefined) =>
    atLeast(profile, "OWNER") && !operatorOf(profile),
  openLocation: (profile: ProfileResponse | undefined) =>
    atLeast(profile, "OWNER"),
  branding: (profile: ProfileResponse | undefined) => atLeast(profile, "OWNER"),
};

/**
 * The locations a person may pick. An owner has them all. Staff and managers
 * have the ones they work at.
 */
export function locationsFor<T extends { id?: string }>(
  profile: ProfileResponse | undefined,
  all: readonly T[],
): T[] {
  if (atLeast(profile, "OWNER")) return [...all];
  const own = new Set(profile?.managedLocationIds ?? []);
  return all.filter((location) => location.id && own.has(location.id));
}

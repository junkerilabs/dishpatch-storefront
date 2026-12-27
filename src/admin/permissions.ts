import type { ProfileResponse } from "@/api/generated/model";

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
  | "reviews"
  | "reports"
  | "payments"
  | "website"
  | "settings"
  | "activity";

export type Section = {
  id: SectionId;
  label: string;
  /** Under /admin. The dashboard is /admin itself. */
  path: string;
  group: "Today" | "Menu" | "Guests" | "Business" | "Setup";
  /** The lowest role that sees it. */
  needs: Role;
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
];

/** The screens this person sees, in order. */
export function sectionsFor(profile: ProfileResponse | undefined) {
  return sections.filter((section) => atLeast(profile, section.needs));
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

/** Only an owner opens a new location or changes the restaurant's branding. */
export const ownerOnly = {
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

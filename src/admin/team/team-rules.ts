import type { AdminUserResponse, ProfileResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { type Role, roleNames, roleOf } from "../permissions";

// Who may do what to whom on the team. It follows the backend's
// docs/security/permissions.md ("Rules on users"), which enforces the same:
// this only decides what to offer, and a refusal is still handled.

const rank: Record<Role, number> = { STAFF: 1, MANAGER: 2, OWNER: 3 };
const staffRoles: readonly Role[] = ["STAFF", "MANAGER", "OWNER"];

/** A person's highest staff role, or none for a guest's account. */
export function staffRole(person: AdminUserResponse): Role | undefined {
  let best: Role | undefined;
  for (const role of person.roles ?? [])
    if (
      staffRoles.includes(role as Role) &&
      (!best || rank[role as Role] > rank[best])
    )
      best = role as Role;
  return best;
}

/** The team: everyone with a staff role, owners first, then by name. */
export function teamOf(people: readonly AdminUserResponse[]) {
  return people
    .filter((person) => staffRole(person))
    .sort(
      (a, b) =>
        rank[staffRole(b) ?? "STAFF"] - rank[staffRole(a) ?? "STAFF"] ||
        (a.name ?? a.email ?? "").localeCompare(b.name ?? b.email ?? ""),
    );
}

/**
 * The roles a person may give: an owner any of them, a manager only Staff.
 * Nobody is offered a role above their own.
 */
export function rolesOffered(me: ProfileResponse | undefined): Role[] {
  const mine = roleOf(me);
  if (mine === "OWNER") return ["STAFF", "MANAGER", "OWNER"];
  if (mine === "MANAGER") return ["STAFF"];
  return [];
}

export const roleMeans: Record<Role, string> = {
  STAFF: "Can see and update orders at their locations.",
  MANAGER:
    "Can also manage the menu, guests, reports, and settings at their locations, and invite staff.",
  OWNER:
    "Full access to every location, including payments, website, team, and activity log.",
};

const isActiveOwner = (person: AdminUserResponse) =>
  staffRole(person) === "OWNER" && person.status === "ACTIVE";

/** True for the only owner who can still sign in. */
export function isLastOwner(
  person: AdminUserResponse,
  team: readonly AdminUserResponse[],
) {
  return isActiveOwner(person) && team.filter(isActiveOwner).length <= 1;
}

export type Allowed = { ok: true } | { ok: false; why: string };
const no = (why: string): Allowed => ({ ok: false, why });
const yes: Allowed = { ok: true };

export const LAST_OWNER_TEXT =
  "This is the only active owner. Assign another owner first.";

/** Whether the signed-in person may change this person's role, and why not. */
export function mayChangeRole(
  me: ProfileResponse | undefined,
  person: AdminUserResponse,
  team: readonly AdminUserResponse[],
): Allowed {
  const mine = roleOf(me);
  const theirs = staffRole(person);
  if (!mine || !theirs || rolesOffered(me).length === 0)
    return no("Your role does not allow this.");
  if (person.id === me?.id) return no("You can’t change your own role.");
  if (rank[theirs] > rank[mine])
    return no(
      `Only an owner can change the role of ${roleNames[theirs].toLowerCase()}s.`,
    );
  if (isLastOwner(person, team)) return no(LAST_OWNER_TEXT);
  return yes;
}

/** Whether the signed-in person may disable or enable this person, and why not. */
export function mayChangeStatus(
  me: ProfileResponse | undefined,
  person: AdminUserResponse,
  team: readonly AdminUserResponse[],
): Allowed {
  const mine = roleOf(me);
  const theirs = staffRole(person);
  if (!mine || !theirs || rank[mine] < rank.MANAGER)
    return no("Your role does not allow this.");
  if (person.id === me?.id) return no("You can’t deactivate your own account.");
  if (rank[theirs] > rank[mine])
    return no("Only an owner can change an owner’s access.");
  if (
    mine === "MANAGER" &&
    theirs === "MANAGER" &&
    person.status === "DISABLED"
  )
    return no("Only an owner can reactivate a manager.");
  if (person.status === "ACTIVE" && isLastOwner(person, team))
    return no(LAST_OWNER_TEXT);
  return yes;
}

/**
 * Whether the signed-in person may take this person's code app off after they
 * lost their phone, and why not. Nobody resets their own: they turn it off
 * with a code.
 */
export function mayResetCodeApp(
  me: ProfileResponse | undefined,
  person: AdminUserResponse,
): Allowed {
  const mine = roleOf(me);
  const theirs = staffRole(person);
  if (!mine || !theirs || rank[mine] < rank.MANAGER)
    return no("Your role does not allow this.");
  if (person.id === me?.id)
    return no("Manage your two-step verification in Settings > Security.");
  if (rank[theirs] > rank[mine])
    return no("Only an owner can reset two-step verification for an owner.");
  return yes;
}

/** What a PIN for the tills looks like, and what to say when one does not. */
export const pinShape = /^[0-9]{4,6}$/;
export const PIN_TEXT = "Use 4 to 6 digits.";

export const emailShape = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Whether the signed-in person may give this person another PIN, and why not:
 * only someone below them. A PIN also approves what a role may do.
 */
export function mayChangePin(
  me: ProfileResponse | undefined,
  person: AdminUserResponse,
): Allowed {
  const mine = roleOf(me);
  const theirs = staffRole(person);
  if (!mine || !theirs || rank[mine] < rank.MANAGER)
    return no("Your role does not allow this.");
  if (person.id === me?.id)
    return no("Change your PIN in Settings > Security.");
  if (theirs === "OWNER") return no("Owners set their own PIN.");
  if (rank[theirs] >= rank[mine])
    return no("Only an owner can change a manager’s PIN.");
  return yes;
}

/**
 * Whether the signed-in person may change the number payroll knows this
 * person by, and why not: an owner everybody's, a manager their staff's.
 */
export function mayChangeNumber(
  me: ProfileResponse | undefined,
  person: AdminUserResponse,
): Allowed {
  const mine = roleOf(me);
  if (mine === "OWNER") return yes;
  return mine === "MANAGER" && staffRole(person) === "STAFF"
    ? yes
    : no("Only an owner can change this.");
}

/** Someone added with only a PIN, who uses the tills and never this admin. */
export const tillOnly = (person: AdminUserResponse) => !person.email;

export type Standing = {
  label: string;
  tone: "ok" | "warn" | "plain" | "info";
};

/** Active, disabled, or still waiting to accept the invitation. */
export function standing(
  person: AdminUserResponse,
  waiting: boolean,
): Standing {
  if (person.status === "DISABLED")
    return { label: tillOnly(person) ? "Inactive" : "Inactive", tone: "warn" };
  if (waiting) return { label: "Invited", tone: "info" };
  if (person.status === "ACTIVE") return { label: "Active", tone: "ok" };
  return { label: "Other", tone: "plain" };
}

/** Why the backend refused, in plain words. Undefined for anything else. */
export function teamProblem(error: unknown): string | undefined {
  if (!(error instanceof ApiProblem)) return undefined;
  switch (error.code) {
    case "USER_ALREADY_EXISTS":
      return "This email already has an account. Use a different email.";
    case "EMAIL_ALREADY_SET":
      return "This person already has an email. They can change it after signing in.";
    case "EMPLOYEE_NUMBER_TAKEN":
      return "This number is already in use.";
    case "STAFF_EMAIL_NOT_VERIFIED":
      return "This person needs to confirm their email first, using the link they were sent.";
    case "LAST_OWNER":
      return LAST_OWNER_TEXT;
    case "ROLE_CHANGE_NOT_ALLOWED":
      return "Only owners can assign manager and owner roles. You can’t change your own role.";
    case "LOCATION_NOT_ASSIGNED":
      return "This person also works at another location, so only an owner can change them.";
    case "SECOND_FACTOR_NOT_SET_UP":
      return "This person doesn’t use two-step verification.";
    case "INVITATION_RATE_LIMITED":
      return "Too many invitations today. Try again tomorrow.";
    default:
      return undefined;
  }
}

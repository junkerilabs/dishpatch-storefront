import { describe, expect, it } from "vitest";
import type { AdminUserResponse, ProfileResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import {
  isLastOwner,
  LAST_OWNER_TEXT,
  mayChangeRole,
  mayChangeStatus,
  rolesOffered,
  staffRole,
  standing,
  teamOf,
  teamProblem,
} from "./team-rules";

const person = (
  id: string,
  role: string,
  more: Partial<AdminUserResponse> = {},
) =>
  ({
    id,
    name: id,
    email: `${id}@example.test`,
    roles: [role],
    status: "ACTIVE",
    ...more,
  }) as AdminUserResponse;
const as = (id: string, role: string) =>
  ({ id, roles: [role] }) as ProfileResponse;

const owner = person("olga", "OWNER");
const second = person("otto", "OWNER");
const manager = person("mia", "MANAGER");
const staff = person("sam", "STAFF");
const guest = person("gus", "CUSTOMER");
const team = [owner, manager, staff];

describe("the team", () => {
  it("leaves guests out, and lists owners first, then by name", () => {
    const zed = person("zed", "STAFF");
    expect(
      teamOf([zed, guest, staff, manager, owner]).map((one) => one.id),
    ).toEqual(["olga", "mia", "sam", "zed"]);
  });

  it("reads the highest staff role of a person", () => {
    expect(
      staffRole(person("x", "STAFF", { roles: ["STAFF", "MANAGER"] })),
    ).toBe("MANAGER");
    expect(staffRole(guest)).toBeUndefined();
    expect(
      staffRole(person("x", "STAFF", { roles: undefined })),
    ).toBeUndefined();
  });
});

describe("the roles a person may give", () => {
  it("offers an owner all three, a manager only Staff, staff none", () => {
    expect(rolesOffered(as("olga", "OWNER"))).toEqual([
      "STAFF",
      "MANAGER",
      "OWNER",
    ]);
    expect(rolesOffered(as("mia", "MANAGER"))).toEqual(["STAFF"]);
    expect(rolesOffered(as("sam", "STAFF"))).toEqual([]);
    expect(rolesOffered(undefined)).toEqual([]);
  });
});

describe("changing a role", () => {
  it("lets an owner change anyone but themselves", () => {
    expect(mayChangeRole(as("olga", "OWNER"), manager, team).ok).toBe(true);
    expect(mayChangeRole(as("olga", "OWNER"), staff, team).ok).toBe(true);
    expect(mayChangeRole(as("olga", "OWNER"), owner, team)).toEqual({
      ok: false,
      why: "You can’t change your own role.",
    });
  });

  it("keeps a manager from someone above them", () => {
    expect(mayChangeRole(as("mia", "MANAGER"), staff, team).ok).toBe(true);
    expect(mayChangeRole(as("mia", "MANAGER"), owner, team)).toEqual({
      ok: false,
      why: "Only an owner can change the role of owners.",
    });
  });

  it("gives staff nothing to change", () => {
    expect(mayChangeRole(as("sam", "STAFF"), manager, team).ok).toBe(false);
  });

  it("keeps the last owner an owner", () => {
    // Another owner looks at the only owner who can still sign in.
    const disabled = { ...second, status: "DISABLED" } as AdminUserResponse;
    expect(isLastOwner(owner, [owner, disabled])).toBe(true);
    expect(isLastOwner(owner, [owner, second])).toBe(false);
    expect(
      mayChangeRole(as("otto", "OWNER"), owner, [owner, disabled]),
    ).toEqual({ ok: false, why: LAST_OWNER_TEXT });
    expect(mayChangeRole(as("otto", "OWNER"), owner, [owner, second]).ok).toBe(
      true,
    );
  });
});

describe("disabling and enabling", () => {
  it("never lets a person disable themselves", () => {
    expect(mayChangeStatus(as("olga", "OWNER"), owner, team)).toEqual({
      ok: false,
      why: "You can’t deactivate your own account.",
    });
  });

  it("lets a manager disable staff, and not touch an owner", () => {
    expect(mayChangeStatus(as("mia", "MANAGER"), staff, team).ok).toBe(true);
    expect(mayChangeStatus(as("mia", "MANAGER"), owner, team).ok).toBe(false);
    expect(mayChangeStatus(as("sam", "STAFF"), staff, team).ok).toBe(false);
  });

  it("leaves enabling a manager to an owner", () => {
    const off = person("max", "MANAGER", { status: "DISABLED" });
    expect(mayChangeStatus(as("mia", "MANAGER"), off, team)).toEqual({
      ok: false,
      why: "Only an owner can reactivate a manager.",
    });
    expect(mayChangeStatus(as("olga", "OWNER"), off, team).ok).toBe(true);
  });

  it("does not disable the last owner, and does enable one", () => {
    const disabled = { ...second, status: "DISABLED" } as AdminUserResponse;
    expect(
      mayChangeStatus(as("otto", "OWNER"), owner, [owner, disabled]),
    ).toEqual({ ok: false, why: LAST_OWNER_TEXT });
    expect(
      mayChangeStatus(as("olga", "OWNER"), disabled, [owner, disabled]).ok,
    ).toBe(true);
  });
});

describe("words", () => {
  it("says where a person stands", () => {
    expect(standing(staff, false).label).toBe("Active");
    expect(standing(staff, true).label).toBe("Invited");
    // Disabled wins over a waiting invitation.
    expect(
      standing({ ...staff, status: "DISABLED" } as AdminUserResponse, true)
        .label,
    ).toBe("Inactive");
  });

  it("puts each refusal in plain words, and leaves the rest alone", () => {
    const refusal = (code: string) =>
      new ApiProblem(
        { code, title: code },
        new Response(null, { status: 409 }),
      );
    for (const code of [
      "USER_ALREADY_EXISTS",
      "STAFF_EMAIL_NOT_VERIFIED",
      "ROLE_CHANGE_NOT_ALLOWED",
      "LOCATION_NOT_ASSIGNED",
      "INVITATION_RATE_LIMITED",
    ])
      expect(teamProblem(refusal(code))).toEqual(expect.any(String));
    expect(teamProblem(refusal("LAST_OWNER"))).toBe(LAST_OWNER_TEXT);
    expect(teamProblem(refusal("SOMETHING_ELSE"))).toBeUndefined();
    expect(teamProblem(new Error("offline"))).toBeUndefined();
  });
});

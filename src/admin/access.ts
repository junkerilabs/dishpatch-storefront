import type { ProfileResponse } from "@/api/generated/model";

/** The admin is for the restaurant's own people. A guest's account never opens it. */
export function canOpenAdmin(profile: ProfileResponse) {
  return (profile.roles ?? []).some(
    (role) => role === "OWNER" || role === "MANAGER" || role === "STAFF",
  );
}

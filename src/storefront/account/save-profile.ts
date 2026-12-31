import {
  getProfile,
  updateProfile,
} from "@/api/generated/endpoints/profile-controller/profile-controller";
import type { ProfileChanges } from "@/api/generated/model";
import { profileChanged } from "@/api/session";

/**
 * Changes the signed-in person's own profile and shows the new one everywhere.
 * What is left out keeps its value.
 */
export async function saveProfile(changes: ProfileChanges) {
  // The version to change is the one on the backend now, read first.
  const now = await getProfile();
  const { data } = await updateProfile(changes, {
    "If-Match": now.headers.get("ETag") ?? "",
  });
  profileChanged(data);
}

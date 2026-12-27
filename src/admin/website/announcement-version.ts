import type { AnnouncementResponse } from "@/api/generated/model";

// The backend's list of announcements carries no versions, and there is no
// way to read one announcement, so a version is only known for one this
// browser created or saved. For any other, "*" asks the backend to take the
// change whatever the version; the editor reads the list again first and
// stops if the announcement is no longer as it was loaded.
const tags = new Map<string, string>();

export function rememberTag(response: {
  data: AnnouncementResponse;
  headers: Headers;
}) {
  const tag = response.headers.get("ETag");
  if (response.data.id && tag) tags.set(response.data.id, tag);
  return response.data;
}

export const knownTag = (id: string | undefined) => tags.get(id ?? "");
export const tagFor = (id: string | undefined) => ({
  "If-Match": knownTag(id) ?? "*",
});
export const forgetTags = () => tags.clear();

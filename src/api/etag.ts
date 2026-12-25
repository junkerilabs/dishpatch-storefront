/** The version of a record just read, to send back in If-Match when saving. */
export function etagOf(response: { headers: Headers } | undefined) {
  return response?.headers.get("ETag") ?? undefined;
}

/**
 * The If-Match header for a save. Without a version the save is not sent:
 * an edit never goes out blind.
 */
export function ifMatch(etag: string | undefined) {
  if (!etag)
    throw new Error(
      "This record's version is not known yet. Reload and try again.",
    );
  return { "If-Match": etag };
}

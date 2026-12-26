import { headers } from "next/headers";
import { cache } from "react";

/** `https://example.com` from a request's own headers. */
export function originOf(host: string | null, forwardedProto: string | null) {
  if (!host) return undefined;
  // Our own front door says how the guest reached it. Without one this is a
  // developer's machine or a test, on plain HTTP.
  const scheme =
    forwardedProto?.split(",")[0]?.trim() === "https" ? "https" : "http";
  const local = /^([a-z0-9-]+\.)?localhost(:\d+)?$/.test(host);
  return `${local ? scheme : "https"}://${host}`;
}

/**
 * The one address search engines are told a restaurant's pages live at.
 *
 * This is the only place that decides it. Today it is the address the
 * request came to, which the backend has already matched to the restaurant
 * (see proxy.ts). The backend's public API does not yet say which of a
 * restaurant's verified domains is its main one; when it does, read it here
 * and every title, link, sitemap and robots file follows.
 */
export const getMainOrigin = cache(async () => {
  const sent = await headers();
  return originOf(sent.get("host"), sent.get("x-forwarded-proto"));
});

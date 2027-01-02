/** demo.localhost:3000 is the restaurant "demo", for local work and tests. */
export function tenantFromHost(host: string | null) {
  return host?.match(/^([a-z0-9-]+)\.localhost(?::\d+)?$/)?.[1];
}

/**
 * Whether this server takes a restaurant's name from a .localhost address. A
 * server that guests reach does not: it knows restaurants by their verified
 * domains alone. "preview" is a live server that is not open to search yet.
 */
const takesLocalNames = () =>
  !["production", "preview"].includes(process.env.SITE_ENVIRONMENT ?? "");

/** Headers a caller may not set for itself: this server sets them. */
export const forwardingHeaderNames = [
  "x-tenant",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-port",
  "x-forwarded-for",
  "x-real-ip",
  "forwarded",
];

/**
 * How a call tells the backend which restaurant it is for. The backend reads
 * `X-Tenant` first, and otherwise looks the site's own domain up in its list
 * of verified domains. It believes `X-Forwarded-Host` only from an address in
 * its `TRUSTED_PROXIES`, so this server's address must be in that list.
 */
export function tenantHeaders(host: string | null, protocol: string) {
  const headers: Record<string, string> = {};
  if (!host) return headers;
  const scheme = protocol.replace(":", "");
  headers["X-Forwarded-Host"] = host;
  headers["X-Forwarded-Proto"] = scheme;
  // Without the port the backend takes the browser's Origin for another
  // site and answers "Invalid CORS request".
  headers["X-Forwarded-Port"] =
    host.match(/:(\d+)$/)?.[1] ?? (scheme === "https" ? "443" : "80");
  const slug = takesLocalNames() ? tenantFromHost(host) : undefined;
  if (slug) headers["X-Tenant"] = slug;
  return headers;
}

/**
 * The guest's address, for the backend's rate limits and bot checks.
 *
 * A caller can write anything in `X-Forwarded-For`, and Next.js passes it on.
 * Only the entries added by our own front doors can be believed, and each
 * front door adds one at the right-hand end. `TRUSTED_PROXY_HOPS` says how
 * many front doors there are. With none (0), the header is all the caller's
 * own, so no address is passed on and the backend counts this server's.
 */
export function clientAddress(forwardedFor: string | null) {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 0);
  if (!forwardedFor || !Number.isInteger(hops) || hops < 1) return undefined;
  const entries = forwardedFor.split(",").map((entry) => entry.trim());
  return entries[entries.length - hops] || undefined;
}

/** Everything a call to the backend carries about where it came from. */
export function backendHeaders(
  request: { get(name: string): string | null },
  protocol: string,
) {
  // Like the address below, the scheme is believed only from a front door of
  // ours. Without one the header is the caller's own.
  const behind = Number(process.env.TRUSTED_PROXY_HOPS ?? 0) >= 1;
  const headers = tenantHeaders(
    request.get("host"),
    (behind && request.get("x-forwarded-proto")) || protocol,
  );
  const address = clientAddress(request.get("x-forwarded-for"));
  if (address) headers["X-Forwarded-For"] = address;
  return headers;
}

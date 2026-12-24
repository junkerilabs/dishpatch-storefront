/** demo.localhost:3000 is the restaurant "demo", for local work and tests. */
export function tenantFromHost(host: string | null) {
  return host?.match(/^([a-z0-9-]+)\.localhost(?::\d+)?$/)?.[1];
}

/** Headers a browser may not set for itself: this server sets them. */
export const tenantHeaderNames = [
  "x-tenant",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-port",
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
  headers["X-Forwarded-Host"] = host;
  headers["X-Forwarded-Proto"] = protocol.replace(":", "");
  const slug = tenantFromHost(host);
  if (slug) headers["X-Tenant"] = slug;
  return headers;
}

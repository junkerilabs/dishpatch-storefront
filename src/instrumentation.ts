/**
 * Runs once when the server starts. A production server must be told where
 * the backend is and how many of our own front doors stand before it.
 * Guessing the second would either let a caller fake its address past the
 * backend's rate limits, or make every guest look like one address.
 */
export function register() {
  if (process.env.NODE_ENV !== "production") return;
  if (!process.env.API_ORIGIN)
    throw new Error("Set API_ORIGIN to the backend's address.");
  if (!/^\d+$/.test(process.env.TRUSTED_PROXY_HOPS ?? ""))
    throw new Error(
      "Set TRUSTED_PROXY_HOPS to the number of proxies in front of this server that add to X-Forwarded-For (0 if none).",
    );
}

import { headers } from "next/headers";
import { tenantHeaders } from "@/lib/tenant";
import { setServerHeaders } from "./http";

/**
 * Imported by the root layouts. Calls made while rendering on the server name
 * the restaurant from the request's own Host header, and pass on the guest's
 * address so the backend's rate limits count guests, not this server.
 */
setServerHeaders(async () => {
  const request = await headers();
  const forwardedFor = request.get("x-forwarded-for");
  return {
    ...tenantHeaders(
      request.get("host"),
      request.get("x-forwarded-proto") ?? "http",
    ),
    ...(forwardedFor && { "X-Forwarded-For": forwardedFor }),
  };
});

import { headers } from "next/headers";
import { tenantFromHost } from "@/lib/tenant";
import { setServerHeaders } from "./http";

/**
 * Imported by the root layouts. Calls made while rendering on the server name
 * the restaurant from the request's own Host header.
 */
setServerHeaders(async (): Promise<Record<string, string>> => {
  const tenant = tenantFromHost((await headers()).get("host"));
  return tenant ? { "X-Tenant": tenant } : {};
});

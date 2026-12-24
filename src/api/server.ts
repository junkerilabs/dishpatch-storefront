import { headers } from "next/headers";
import { backendHeaders } from "@/lib/tenant";
import { setServerHeaders } from "./http";

/**
 * Imported by the root layouts. Calls made while rendering on the server name
 * the restaurant from the request's own Host header, and pass on the guest's
 * address so the backend's rate limits count guests, not this server.
 */
setServerHeaders(async () => backendHeaders(await headers(), "http"));

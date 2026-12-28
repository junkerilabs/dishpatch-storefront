import { connection } from "next/server";
import { cache } from "react";
import { getClientConfig } from "@/api/generated/endpoints/client-config-controller/client-config-controller";
import { consoleOrigin } from "./operator/console-origin";

export type AdminSite = {
  /** The restaurant's name, as the backend has it for this address. */
  restaurant: string;
  /** Present when the backend may ask for a bot check. */
  turnstileSiteKey: string | undefined;
  /** Where operators come from, or "" when this site lets none in (DS-106). */
  consoleOrigin: string;
};

/** Which restaurant this admin belongs to. Asked once a request. */
export const getAdminSite = cache(async (): Promise<AdminSite> => {
  // Only on a real request, never while a page is prepared ahead of time.
  await connection();
  const { data } = await getClientConfig();
  return {
    restaurant: data.name ?? "this restaurant",
    turnstileSiteKey: data.publicKeys?.turnstileSiteKey,
    consoleOrigin: consoleOrigin(),
  };
});

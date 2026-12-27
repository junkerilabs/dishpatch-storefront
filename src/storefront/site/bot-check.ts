import type { ClientConfigResponse } from "@/api/generated/model";

/**
 * The site key for the bot check, when the restaurant has the check on. The
 * backend sends it as `publicKeys.turnstileSiteKey`; without the key there
 * is no check to show, and the backend then asks for none.
 */
export function botCheckKey(
  restaurant: ClientConfigResponse | undefined,
): string | undefined {
  if (!restaurant?.features?.botProtection) return undefined;
  return restaurant.publicKeys?.turnstileSiteKey || undefined;
}

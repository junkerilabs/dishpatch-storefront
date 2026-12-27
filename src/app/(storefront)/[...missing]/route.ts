import "@/api/server";
import { notFoundPage } from "@/lib/system-page";
import { getSite } from "@/storefront/site/get-site";
import { lookOf } from "@/storefront/site/site-look";

/**
 * Any address no page answers: "page not found", in the restaurant's theme,
 * with status 404. A route handler answers, because a page would have begun
 * to stream with status 200 before it knew.
 */
async function missing() {
  // Without the restaurant's design the plain page still says it.
  const site = await getSite().catch(() => undefined);
  return notFoundPage(site && lookOf(site));
}

export {
  missing as DELETE,
  missing as GET,
  missing as HEAD,
  missing as PATCH,
  missing as POST,
  missing as PUT,
};

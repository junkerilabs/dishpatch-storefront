import "@/api/server";
import type { MetadataRoute } from "next";
import { getMainOrigin } from "@/storefront/site/main-address";
import { siteRobots } from "@/storefront/site/seo";

/** Each restaurant's own robots file, at its own address. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  return siteRobots(
    await getMainOrigin(),
    process.env.SITE_ENVIRONMENT === "production",
  );
}

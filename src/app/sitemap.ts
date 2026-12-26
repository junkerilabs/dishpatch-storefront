import "@/api/server";
import type { MetadataRoute } from "next";
import { getSite } from "@/storefront/site/get-site";
import { getMainOrigin } from "@/storefront/site/main-address";
import { siteSitemap } from "@/storefront/site/seo";

/** Each restaurant's own sitemap: the pages a guest can reach without an account. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [site, origin] = await Promise.all([getSite(), getMainOrigin()]);
  return origin ? siteSitemap(site, origin) : [];
}

import "@/storefront/storefront.css";
import "@/api/server";
import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { getSite } from "@/storefront/site/get-site";
import { getSiteConfig } from "@/storefront/site/get-site-config";
import { getMainOrigin } from "@/storefront/site/main-address";
import { siteMetadata } from "@/storefront/site/seo";
import { SiteFrame } from "@/storefront/site/site-frame";

/**
 * Every guest page's title, description, main address, preview picture and
 * icon, from the restaurant the request is for.
 */
export async function generateMetadata(): Promise<Metadata> {
  const [site, origin] = await Promise.all([getSite(), getMainOrigin()]);
  return siteMetadata(site, origin);
}

export default function StorefrontLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {/* Nothing shows until the restaurant's theme is known. */}
        <Suspense fallback={null}>
          <PublishedSite>{children}</PublishedSite>
        </Suspense>
      </body>
    </html>
  );
}

async function PublishedSite({ children }: { children: ReactNode }) {
  return <SiteFrame config={await getSiteConfig()}>{children}</SiteFrame>;
}

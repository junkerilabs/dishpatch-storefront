import "@/storefront/storefront.css";
import "@/api/server";
import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { getSiteConfig } from "@/storefront/site/get-site-config";
import { SiteFrame } from "@/storefront/site/site-frame";

export const metadata: Metadata = { title: "Order online" };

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

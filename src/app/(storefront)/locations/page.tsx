import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LocatePage } from "@/storefront/locate/locate-page";
import { getSite } from "@/storefront/site/get-site";
import { pages } from "@/storefront/site/pages";

export const metadata: Metadata = { title: "Choose a location" };

export default function Locations() {
  return (
    <Suspense fallback={null}>
      <LiveLocations />
    </Suspense>
  );
}

async function LiveLocations() {
  const site = await getSite();
  // With one location there is nothing to choose.
  if (site.locations.length < 2) redirect(pages.menu);
  return <LocatePage site={site} />;
}

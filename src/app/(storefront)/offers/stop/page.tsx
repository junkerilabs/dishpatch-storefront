import type { Metadata } from "next";
import { Suspense } from "react";
import { StopOffersPage } from "@/storefront/offers/stop-offers-page";
import { getSite } from "@/storefront/site/get-site";

export const metadata: Metadata = {
  title: "Unsubscribe from offers",
  robots: { index: false },
  // The link's address holds a token: keep it out of the Referer header.
  referrer: "no-referrer",
};

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Live />
    </Suspense>
  );
}

async function Live() {
  return <StopOffersPage site={await getSite()} />;
}

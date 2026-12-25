import type { Metadata } from "next";
import { Suspense } from "react";
import { getSite } from "@/storefront/site/get-site";
import { TrackPage } from "@/storefront/tracking/track-page";

// The address holds the order's link: keep it out of search results and out
// of the Referer header of anything this page opens.
export const metadata: Metadata = {
  title: "Your order",
  robots: { index: false },
  referrer: "no-referrer",
};

export default function Track() {
  return (
    <Suspense fallback={null}>
      <LiveTrack />
    </Suspense>
  );
}

async function LiveTrack() {
  return <TrackPage site={await getSite()} />;
}

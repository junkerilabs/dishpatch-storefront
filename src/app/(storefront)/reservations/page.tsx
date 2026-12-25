import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingPage } from "@/storefront/reserve/reserve-page";
import { getSite } from "@/storefront/site/get-site";

// A guest's own booking: not for search engines, and its link is not passed
// on to other sites.
export const metadata: Metadata = {
  title: "Your booking",
  robots: { index: false },
  referrer: "no-referrer",
};

export default function Reservations() {
  return (
    <Suspense fallback={null}>
      <LiveBooking />
    </Suspense>
  );
}

async function LiveBooking() {
  return <BookingPage site={await getSite()} />;
}

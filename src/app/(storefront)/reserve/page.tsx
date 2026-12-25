import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getReservationOptions } from "@/api/generated/endpoints/guest-reservation-controller/guest-reservation-controller";
import { ReservePage } from "@/storefront/reserve/reserve-page";
import { getSite } from "@/storefront/site/get-site";

export const metadata: Metadata = { title: "Book a table" };

export default function Reserve() {
  return (
    <Suspense fallback={null}>
      <LiveReserve />
    </Suspense>
  );
}

async function LiveReserve() {
  const site = await getSite();
  const options = site.location?.id
    ? await getReservationOptions(site.location.id).then(
        (response) => response.data,
        () => undefined,
      )
    : undefined;
  // A location that takes no reservations has no such page.
  if (!options?.enabled) notFound();
  return <ReservePage site={site} options={options} />;
}

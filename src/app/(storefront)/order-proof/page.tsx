import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { listLocations } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import { getLocationMenu } from "@/api/generated/endpoints/public-menu-controller/public-menu-controller";
import { Skeleton } from "@/components/ui/skeleton";
import { OrderPage } from "@/storefront/order-page";
import { getRestaurant } from "@/storefront/site/restaurant";

// A builders' page that nothing links to.
export const metadata: Metadata = { robots: { index: false } };

export default function OrderProofPage() {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-40" />}>
      <Restaurant />
    </Suspense>
  );
}

/**
 * The stack proof's ordering page. Nothing links to it. It is kept, with its
 * tests, until the cart and checkout stories replace what it proves. Which restaurant this is comes from the Host
 * header, on each request.
 */
async function Restaurant() {
  const [config, locations] = await Promise.all([
    getRestaurant(),
    listLocations(),
  ]);
  const location = locations.data.content?.[0];
  if (!location?.id) notFound();
  const menu = await getLocationMenu(location.id);

  return <OrderPage config={config} location={location} menu={menu.data} />;
}

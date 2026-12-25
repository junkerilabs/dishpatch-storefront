import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getClientConfig } from "@/api/generated/endpoints/client-config-controller/client-config-controller";
import { listLocations } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import { getLocationMenu } from "@/api/generated/endpoints/public-menu-controller/public-menu-controller";
import { Skeleton } from "@/components/ui/skeleton";
import { tenantFromHost } from "@/lib/tenant";
import { OrderPage } from "@/storefront/order-page";

export default function HomePage() {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-40" />}>
      <Restaurant />
    </Suspense>
  );
}

/** Which restaurant this is comes from the Host header, on each request. */
async function Restaurant() {
  const tenant = tenantFromHost((await headers()).get("host"));
  if (!tenant) notFound();

  const request = { headers: { "X-Tenant": tenant } };
  const [config, locations] = await Promise.all([
    getClientConfig(request),
    listLocations(undefined, request),
  ]);
  const location = locations.data.content?.[0];
  if (!location?.id) notFound();
  const menu = await getLocationMenu(location.id, request);

  return (
    <OrderPage config={config.data} location={location} menu={menu.data} />
  );
}

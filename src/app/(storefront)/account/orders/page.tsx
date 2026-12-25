import type { Metadata } from "next";
import { Suspense } from "react";
import { OrdersPage } from "@/storefront/account/orders-page";
import { getCategories } from "@/storefront/site/dishes";
import { getSite } from "@/storefront/site/get-site";
import { hasRewards } from "@/storefront/site/rewards";

export const metadata: Metadata = {
  title: "Your orders",
  robots: { index: false },
};

export default function Orders() {
  return (
    <Suspense fallback={null}>
      <LiveOrders />
    </Suspense>
  );
}

async function LiveOrders() {
  const site = await getSite();
  const categories = await getCategories(
    site.location?.id,
    site.details?.currency,
  );
  return (
    <OrdersPage
      site={site}
      rewards={await hasRewards(site)}
      dishes={categories.flatMap((category) => category.dishes)}
    />
  );
}

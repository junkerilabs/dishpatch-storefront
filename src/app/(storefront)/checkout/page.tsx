import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckoutPage } from "@/storefront/ordering/checkout-page";
import { getCategories } from "@/storefront/site/dishes";
import { getSite } from "@/storefront/site/get-site";

export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false },
};

export default function Checkout() {
  return (
    <Suspense fallback={null}>
      <LiveCheckout />
    </Suspense>
  );
}

async function LiveCheckout() {
  const site = await getSite();
  const categories = await getCategories(
    site.location?.id,
    site.details?.currency,
  );
  return (
    <CheckoutPage
      site={site}
      dishes={categories.flatMap((category) => category.dishes)}
    />
  );
}

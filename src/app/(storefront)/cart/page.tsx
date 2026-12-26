import type { Metadata } from "next";
import { Suspense } from "react";
import { CartPage } from "@/storefront/ordering/cart-page";
import { getCategories } from "@/storefront/site/dishes";
import { getSite } from "@/storefront/site/get-site";

// A guest's own order is not a page for search engines.
export const metadata: Metadata = {
  title: "Your order",
  robots: { index: false },
};

export default function Cart() {
  return (
    <Suspense fallback={null}>
      <LiveCart />
    </Suspense>
  );
}

async function LiveCart() {
  const site = await getSite();
  const categories = await getCategories(
    site.location?.id,
    site.details?.currency,
  );
  return (
    <CartPage
      site={site}
      dishes={categories.flatMap((category) => category.dishes)}
    />
  );
}

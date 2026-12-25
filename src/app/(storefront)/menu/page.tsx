import { Suspense } from "react";
import { MenuPage } from "@/storefront/menu/menu-page";
import { getCategories } from "@/storefront/site/dishes";
import { getSite } from "@/storefront/site/get-site";

export default function Menu() {
  return (
    <Suspense fallback={null}>
      <LiveMenu />
    </Suspense>
  );
}

async function LiveMenu() {
  const site = await getSite();
  const categories = await getCategories(
    site.location?.id,
    site.details?.currency,
  );
  return <MenuPage site={site} categories={categories} />;
}

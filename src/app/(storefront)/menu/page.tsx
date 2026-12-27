import type { Metadata } from "next";
import { Suspense } from "react";
import { getLocationMenu } from "@/api/generated/endpoints/public-menu-controller/public-menu-controller";
import { MenuPage } from "@/storefront/menu/menu-page";
import { readCategories } from "@/storefront/site/dishes";
import { getSite } from "@/storefront/site/get-site";
import { JsonLd } from "@/storefront/site/json-ld";
import { getMainOrigin } from "@/storefront/site/main-address";
import { menuJsonLd } from "@/storefront/site/seo";

export const metadata: Metadata = {
  title: "Menu",
  description:
    "The full menu with prices. Order online for pickup or delivery.",
};

export default function Menu() {
  return (
    <Suspense fallback={null}>
      <LiveMenu />
    </Suspense>
  );
}

async function LiveMenu() {
  const [site, origin] = await Promise.all([getSite(), getMainOrigin()]);
  const menu = site.location?.id
    ? (await getLocationMenu(site.location.id)).data
    : undefined;
  const data = origin && menuJsonLd(site, origin, menu);
  return (
    <>
      {data && <JsonLd thing={data} />}
      <MenuPage
        site={site}
        categories={readCategories(menu, site.details?.currency)}
      />
    </>
  );
}

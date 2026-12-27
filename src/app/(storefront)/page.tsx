import { Suspense } from "react";
import { HomePage } from "@/storefront/sections/render";
import { getSite } from "@/storefront/site/get-site";
import { JsonLd } from "@/storefront/site/json-ld";
import { getMainOrigin } from "@/storefront/site/main-address";
import { restaurantJsonLd } from "@/storefront/site/seo";

export default function Home() {
  return (
    <Suspense fallback={null}>
      <PublishedHome />
    </Suspense>
  );
}

async function PublishedHome() {
  const [site, origin] = await Promise.all([getSite(), getMainOrigin()]);
  return (
    <>
      {origin && <JsonLd thing={restaurantJsonLd(site, origin)} />}
      <HomePage site={site} />
    </>
  );
}

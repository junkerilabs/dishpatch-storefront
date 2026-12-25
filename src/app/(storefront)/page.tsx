import { Suspense } from "react";
import { HomePage } from "@/storefront/sections/render";
import { getSite } from "@/storefront/site/get-site";

export default function Home() {
  return (
    <Suspense fallback={null}>
      <PublishedHome />
    </Suspense>
  );
}

async function PublishedHome() {
  return <HomePage site={await getSite()} />;
}

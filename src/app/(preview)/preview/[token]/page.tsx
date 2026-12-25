import { Suspense } from "react";
import { getSitePreview } from "@/storefront/site/get-site-config";
import { HomeOutline } from "@/storefront/site/home-outline";
import { getRestaurant } from "@/storefront/site/restaurant";
import { SiteFrame } from "@/storefront/site/site-frame";

/**
 * The home page as it would look with a design that is not live yet, for the
 * restaurant's staff and for Dishpatch. The link works for an hour.
 */
export default function PreviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Preview params={params} />
    </Suspense>
  );
}

async function Preview({ params }: { params: Promise<{ token: string }> }) {
  const config = await getSitePreview((await params).token);
  if (config === "ended")
    return (
      <main className="mx-auto grid min-h-svh max-w-md content-center gap-3 p-6">
        <h1 className="m-0 font-semibold text-2xl">This preview has ended</h1>
        <p className="m-0 text-muted-foreground">
          A preview link works for one hour. Open the Website screen in the
          restaurant admin to make a new one.
        </p>
      </main>
    );

  const restaurant = await getRestaurant();
  return (
    <SiteFrame config={config}>
      <p
        role="status"
        className="m-0 bg-ink px-4 py-2 text-center font-semibold text-[15px] text-page"
      >
        Preview. Guests do not see this until it is published.
      </p>
      <main>
        <HomeOutline config={config} name={restaurant.name ?? ""} />
      </main>
    </SiteFrame>
  );
}

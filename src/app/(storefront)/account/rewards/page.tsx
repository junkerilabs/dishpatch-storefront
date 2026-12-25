import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RewardsPage } from "@/storefront/account/rewards-page";
import { getSite } from "@/storefront/site/get-site";
import { pages } from "@/storefront/site/pages";
import { getRewardLines } from "@/storefront/site/rewards";

export const metadata: Metadata = {
  title: "Rewards",
  robots: { index: false },
};

export default function Rewards() {
  return (
    <Suspense fallback={null}>
      <LiveRewards />
    </Suspense>
  );
}

async function LiveRewards() {
  const site = await getSite();
  const lines = await getRewardLines(
    site.details?.currency,
    site.location?.id,
  ).catch(() => undefined);
  // No program here: nothing about rewards is shown.
  if (!lines) redirect(pages.account ?? pages.home);
  return <RewardsPage site={site} lines={lines} />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GiftCardPage } from "@/storefront/gift-cards/gift-card-page";
import { getSite } from "@/storefront/site/get-site";

export const metadata: Metadata = { title: "Gift cards" };

type Props = PageProps<"/gift-cards">;

export default function GiftCards(props: Props) {
  return (
    <Suspense fallback={null}>
      <LiveGiftCards {...props} />
    </Suspense>
  );
}

async function LiveGiftCards({ searchParams }: Props) {
  const [site, { purchase }] = await Promise.all([getSite(), searchParams]);
  // Whoever comes back from their bank sees their purchase, whatever the
  // restaurant sells by then.
  const back =
    typeof purchase === "string" && /^[\da-f-]{36}$/i.test(purchase)
      ? purchase
      : undefined;
  if (!site.giftCards && !back) notFound();
  return <GiftCardPage site={site} purchase={back} />;
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { GiftCardPage } from "@/admin/gift-cards/gift-card-page";

export const metadata: Metadata = { title: "Gift card" };

export default function CardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Loaded params={params} />
    </Suspense>
  );
}

async function Loaded({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Keyed, so one card's page never shows another's new code.
  return <GiftCardPage key={id} cardId={id} />;
}

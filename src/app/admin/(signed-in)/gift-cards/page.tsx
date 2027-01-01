import type { Metadata } from "next";
import { Suspense } from "react";
import { GiftCardsScreen } from "@/admin/gift-cards/gift-cards-screen";

export const metadata: Metadata = { title: "Gift cards" };

export default function GiftCardsPage() {
  return (
    <Suspense fallback={null}>
      <GiftCardsScreen />
    </Suspense>
  );
}

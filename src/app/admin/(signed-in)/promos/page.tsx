import type { Metadata } from "next";
import { Suspense } from "react";
import { PromosScreen } from "@/admin/promos/promos-screen";

export const metadata: Metadata = { title: "Rewards and promos" };

export default function PromosPage() {
  return (
    <Suspense fallback={null}>
      <PromosScreen />
    </Suspense>
  );
}

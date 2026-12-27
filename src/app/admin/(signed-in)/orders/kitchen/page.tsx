import type { Metadata } from "next";
import { Suspense } from "react";
import { KitchenView } from "@/admin/orders/kitchen-view";

export const metadata: Metadata = { title: "Kitchen" };

export default function KitchenPage() {
  return (
    <Suspense fallback={null}>
      <KitchenView />
    </Suspense>
  );
}

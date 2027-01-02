import type { Metadata } from "next";
import { Suspense } from "react";
import { PromoEditor } from "@/admin/promos/promo-editor";

export const metadata: Metadata = { title: "Create promo code" };

export default function NewCodePage() {
  return (
    <Suspense fallback={null}>
      <PromoEditor />
    </Suspense>
  );
}

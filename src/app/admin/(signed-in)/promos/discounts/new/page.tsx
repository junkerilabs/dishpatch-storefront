import type { Metadata } from "next";
import { Suspense } from "react";
import { DiscountEditor } from "@/admin/promos/discount-editor";

export const metadata: Metadata = { title: "New discount" };

export default function NewDiscountPage() {
  return (
    <Suspense fallback={null}>
      <DiscountEditor />
    </Suspense>
  );
}

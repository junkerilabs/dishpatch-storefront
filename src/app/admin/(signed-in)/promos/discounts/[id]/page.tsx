import type { Metadata } from "next";
import { Suspense } from "react";
import { DiscountEditor } from "@/admin/promos/discount-editor";

export const metadata: Metadata = { title: "Automatic discount" };

export default function DiscountPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Editor params={params} />
    </Suspense>
  );
}

async function Editor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Keyed, so one discount’s page never shows what was typed on another’s.
  return <DiscountEditor key={id} discountId={id} />;
}

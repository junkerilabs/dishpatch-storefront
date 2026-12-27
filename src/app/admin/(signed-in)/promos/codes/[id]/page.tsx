import type { Metadata } from "next";
import { Suspense } from "react";
import { PromoEditor } from "@/admin/promos/promo-editor";

export const metadata: Metadata = { title: "Promo code" };

export default function CodePage({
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
  // Keyed, so one code's page never shows what was typed on another's.
  return <PromoEditor key={id} codeId={id} />;
}

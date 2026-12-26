import type { Metadata } from "next";
import { Suspense } from "react";
import { ItemEditor } from "@/admin/menu/item-editor";

export const metadata: Metadata = { title: "Menu item" };

export default function ItemPage({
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
  return (
    <ItemEditor
      itemId={(await params).id}
      uploadOrigin={process.env.MEDIA_UPLOAD_ORIGIN ?? ""}
    />
  );
}

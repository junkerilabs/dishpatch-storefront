import type { Metadata } from "next";
import { Suspense } from "react";
import { AnnouncementEditor } from "@/admin/website/announcement-editor";

export const metadata: Metadata = { title: "Announcement" };

export default function AnnouncementPage({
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
    <AnnouncementEditor
      announcementId={(await params).id}
      uploadOrigin={process.env.MEDIA_UPLOAD_ORIGIN ?? ""}
    />
  );
}

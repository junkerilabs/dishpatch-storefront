import type { Metadata } from "next";
import { Suspense } from "react";
import { AnnouncementEditor } from "@/admin/website/announcement-editor";

export const metadata: Metadata = { title: "New announcement" };

export default function NewAnnouncementPage() {
  return (
    <Suspense fallback={null}>
      <AnnouncementEditor
        uploadOrigin={process.env.MEDIA_UPLOAD_ORIGIN ?? ""}
      />
    </Suspense>
  );
}

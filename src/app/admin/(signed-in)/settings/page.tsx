import type { Metadata } from "next";
import { Suspense } from "react";
import { SettingsScreen } from "@/admin/settings/settings-screen";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsScreen uploadOrigin={process.env.MEDIA_UPLOAD_ORIGIN ?? ""} />
    </Suspense>
  );
}

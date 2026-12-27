import type { Metadata } from "next";
import { Suspense } from "react";
import { ActivityLog } from "@/admin/settings/activity-log";

export const metadata: Metadata = { title: "Activity log" };

export default function ActivityPage() {
  return (
    <Suspense fallback={null}>
      <ActivityLog />
    </Suspense>
  );
}

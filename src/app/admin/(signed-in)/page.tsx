import type { Metadata } from "next";
import { Suspense } from "react";
import { Dashboard } from "@/admin/dashboard/dashboard";
import { IdeaDashboard } from "@/admin/ideas/dashboard";
import { Idea } from "@/admin/ideas/idea";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={null}>
      <Idea idea={<IdeaDashboard />} now={<Dashboard />} />
    </Suspense>
  );
}

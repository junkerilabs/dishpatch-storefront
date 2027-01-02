import type { Metadata } from "next";
import { Suspense } from "react";
import { Members } from "@/admin/rewards/members";

export const metadata: Metadata = { title: "Loyalty members" };

export default function MembersPage() {
  return (
    <Suspense fallback={null}>
      <Members />
    </Suspense>
  );
}

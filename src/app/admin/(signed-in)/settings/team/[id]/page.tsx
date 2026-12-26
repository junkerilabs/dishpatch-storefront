import type { Metadata } from "next";
import { Suspense } from "react";
import { PersonPage } from "@/admin/team/person-page";

export const metadata: Metadata = { title: "Team" };

export default function TeamPersonPage() {
  return (
    <Suspense fallback={null}>
      <PersonPage />
    </Suspense>
  );
}

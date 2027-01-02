import type { Metadata } from "next";
import { Suspense } from "react";
import { ProgramEditor } from "@/admin/rewards/program-editor";

export const metadata: Metadata = { title: "Loyalty program" };

export default function ProgramPage() {
  return (
    <Suspense fallback={null}>
      <ProgramEditor />
    </Suspense>
  );
}

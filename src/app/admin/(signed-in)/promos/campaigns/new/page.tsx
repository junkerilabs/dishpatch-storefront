import type { Metadata } from "next";
import { Suspense } from "react";
import { CampaignEditor } from "@/admin/rewards/campaign-editor";

export const metadata: Metadata = { title: "Create campaign" };

export default function NewCampaignPage() {
  return (
    <Suspense fallback={null}>
      <CampaignEditor />
    </Suspense>
  );
}

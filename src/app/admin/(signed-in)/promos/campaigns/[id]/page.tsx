import type { Metadata } from "next";
import { Suspense } from "react";
import { CampaignEditor } from "@/admin/rewards/campaign-editor";

export const metadata: Metadata = { title: "Campaign" };

export default function CampaignPage({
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
  const { id } = await params;
  // Keyed, so one campaign's page never shows what was typed on another's.
  return <CampaignEditor key={id} campaignId={id} />;
}

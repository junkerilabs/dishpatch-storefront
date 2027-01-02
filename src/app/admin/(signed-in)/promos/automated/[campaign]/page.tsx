import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CampaignEditor } from "@/admin/automated-campaigns/campaign-editor";
import { automatedCampaigns } from "@/admin/automated-campaigns/campaign-rules";

export const metadata: Metadata = { title: "Automated campaign" };

export default function AutomatedCampaignPage({
  params,
}: {
  params: Promise<{ campaign: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Editor params={params} />
    </Suspense>
  );
}

async function Editor({ params }: { params: Promise<{ campaign: string }> }) {
  const { campaign } = await params;
  if (!automatedCampaigns.some(({ slug }) => slug === campaign)) notFound();
  // Keyed, so one campaign's page never shows what was typed on another's.
  return <CampaignEditor key={campaign} slug={campaign} />;
}

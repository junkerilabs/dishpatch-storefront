import type { Metadata } from "next";
import { Suspense } from "react";
import { RewardEditor } from "@/admin/rewards/reward-editor";

export const metadata: Metadata = { title: "Reward" };

export default function RewardPage({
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
  // Keyed, so one reward's page never shows what was typed on another's.
  return <RewardEditor key={id} rewardId={id} />;
}

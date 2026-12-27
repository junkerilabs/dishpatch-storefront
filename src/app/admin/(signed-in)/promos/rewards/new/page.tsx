import type { Metadata } from "next";
import { Suspense } from "react";
import { RewardEditor } from "@/admin/rewards/reward-editor";

export const metadata: Metadata = { title: "New reward" };

export default function NewRewardPage() {
  return (
    <Suspense fallback={null}>
      <RewardEditor />
    </Suspense>
  );
}

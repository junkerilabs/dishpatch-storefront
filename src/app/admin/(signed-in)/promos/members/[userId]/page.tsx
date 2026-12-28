import type { Metadata } from "next";
import { Suspense } from "react";
import { MemberPage } from "@/admin/rewards/member-page";

export const metadata: Metadata = { title: "Rewards member" };

export default function MemberRoute({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Member params={params} />
    </Suspense>
  );
}

async function Member({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  // Keyed, so one member's page never shows what was typed on another's.
  return <MemberPage key={userId} userId={userId} />;
}

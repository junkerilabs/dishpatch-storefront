import type { Metadata } from "next";
import { Suspense } from "react";
import { ApproveChatAgent } from "@/admin/connect/approve-chat-agent";
import { getAdminSite } from "@/admin/get-restaurant";

export const metadata: Metadata = { title: "Connect a chat agent" };

export default function ConnectPage() {
  return (
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  );
}

async function Screen() {
  const { restaurant } = await getAdminSite();
  return <ApproveChatAgent restaurant={restaurant} />;
}

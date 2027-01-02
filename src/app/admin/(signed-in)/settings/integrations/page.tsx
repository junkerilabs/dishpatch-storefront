import type { Metadata } from "next";
import { Suspense } from "react";
import { Integrations } from "@/admin/settings/integrations";

export const metadata: Metadata = { title: "Integrations" };

export default function IntegrationsPage() {
  return (
    <Suspense fallback={null}>
      <Integrations />
    </Suspense>
  );
}

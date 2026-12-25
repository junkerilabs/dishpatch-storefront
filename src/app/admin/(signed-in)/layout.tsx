import { type ReactNode, Suspense } from "react";
import { AdminGate } from "@/admin/admin-gate";
import { getAdminSite } from "@/admin/get-restaurant";

export default function SignedInLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}

async function Gate({ children }: { children: ReactNode }) {
  return <AdminGate site={await getAdminSite()}>{children}</AdminGate>;
}

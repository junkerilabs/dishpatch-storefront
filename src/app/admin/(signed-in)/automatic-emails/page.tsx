import type { Metadata } from "next";
import { Suspense } from "react";
import { AutomaticEmails } from "@/admin/automatic-emails/emails-screen";

export const metadata: Metadata = { title: "Automatic emails" };

export default function AutomaticEmailsPage() {
  return (
    <Suspense fallback={null}>
      <AutomaticEmails />
    </Suspense>
  );
}

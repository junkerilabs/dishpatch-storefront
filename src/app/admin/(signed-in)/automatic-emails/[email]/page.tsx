import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EmailEditor } from "@/admin/automatic-emails/email-editor";
import { emailKinds } from "@/admin/automatic-emails/email-rules";

export const metadata: Metadata = { title: "Automatic email" };

export default function AutomaticEmailPage({
  params,
}: {
  params: Promise<{ email: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Editor params={params} />
    </Suspense>
  );
}

async function Editor({ params }: { params: Promise<{ email: string }> }) {
  const { email } = await params;
  if (!emailKinds.some(({ slug }) => slug === email)) notFound();
  // Keyed, so one email's page never shows what was typed on another's.
  return <EmailEditor key={email} slug={email} />;
}

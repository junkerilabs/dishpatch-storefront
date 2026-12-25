import { notFound } from "next/navigation";
import { Suspense } from "react";
import { sections } from "@/admin/permissions";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";

/**
 * A section of the admin whose screen is not built yet. It keeps the
 * navigation whole, and says plainly that there is nothing here so far.
 */
export default function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Screen params={params} />
    </Suspense>
  );
}

async function Screen({ params }: { params: Promise<{ section: string }> }) {
  const { section: name } = await params;
  const section = sections.find(({ path }) => path === `/${name}`);
  if (!section) notFound();
  return (
    <PageMain>
      <PageHeader title={section.label} />
      <Notice tone="info" quiet>
        <p>This screen is not built yet.</p>
      </Notice>
    </PageMain>
  );
}

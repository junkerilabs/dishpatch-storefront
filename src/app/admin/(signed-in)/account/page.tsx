import type { Metadata } from "next";
import { Security } from "@/admin/settings/security";
import { PageHeader, PageMain } from "@/components/admin/page-header";

export const metadata: Metadata = { title: "Your sign-in" };

/**
 * A person's own password, code app and devices. Managers and owners have the
 * same under Settings, Security, which staff do not see.
 */
export default function AccountPage() {
  return (
    <PageMain>
      <PageHeader title="Your sign-in" />
      <Security owner={false} manager={false} locationId={undefined} />
    </PageMain>
  );
}

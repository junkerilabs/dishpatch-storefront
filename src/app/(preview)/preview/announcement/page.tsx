import { Suspense } from "react";
import { AnnouncementPreview } from "@/storefront/announce/announcement-preview";
import { getSiteConfig } from "@/storefront/site/get-site-config";
import { SiteFrame } from "@/storefront/site/site-frame";

/**
 * An empty page in the site's live theme that draws one announcement. The
 * admin's Website screen shows it in a frame, so the theme's code stays out
 * of the admin. It holds nothing of the restaurant's until the editor, on
 * the same site, sends it an announcement.
 */
export default function AnnouncementPreviewPage() {
  return (
    <Suspense fallback={null}>
      <Themed />
    </Suspense>
  );
}

async function Themed() {
  return (
    <SiteFrame config={await getSiteConfig()}>
      <AnnouncementPreview />
    </SiteFrame>
  );
}

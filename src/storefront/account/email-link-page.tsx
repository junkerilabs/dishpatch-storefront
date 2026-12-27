import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { EmailLink } from "./email-links";

export function EmailLinkPage({
  site,
  kind,
}: {
  site: Site;
  kind: "verify" | "change";
}) {
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-10 pb-20">
        <EmailLink kind={kind} />
      </div>
    </SiteShell>
  );
}

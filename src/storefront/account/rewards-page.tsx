import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { AccountFrame } from "./account-frame";
import { Rewards } from "./rewards";

export function RewardsPage({ site, lines }: { site: Site; lines: string[] }) {
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-8 pb-[72px]">
        <AccountFrame title="Rewards" rewards>
          <Rewards
            restaurant={site.name}
            lines={lines}
            currency={site.details?.currency}
            locationId={site.location?.id}
            timeZone={site.location?.timeZone}
          />
        </AccountFrame>
      </div>
    </SiteShell>
  );
}

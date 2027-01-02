import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { Account } from "./account";
import { AccountFrame } from "./account-frame";

export function AccountPage({
  site,
  rewards,
}: {
  site: Site;
  rewards: boolean;
}) {
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-8 pb-[72px]">
        <AccountFrame title="Your account" rewards={rewards}>
          <Account
            restaurant={site.name}
            countryCode={site.locations[0]?.address?.countryCode ?? "US"}
            locations={site.locations.map(({ id, name }) => ({ id, name }))}
          />
        </AccountFrame>
      </div>
    </SiteShell>
  );
}

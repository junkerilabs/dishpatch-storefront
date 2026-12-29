import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import type { Dish } from "@/storefront/site/dishes";
import { AccountFrame } from "./account-frame";
import { Orders } from "./orders";

export function OrdersPage({
  site,
  dishes,
  rewards,
}: {
  site: Site;
  dishes: Dish[];
  rewards: boolean;
}) {
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-8 pb-[72px]">
        <AccountFrame title="Your orders" columns={false} rewards={rewards}>
          <Orders
            dishes={dishes}
            locationId={site.location?.id}
            timeZone={site.location?.timeZone}
            locations={Object.fromEntries(
              site.locations.flatMap((location) =>
                location.id && location.name
                  ? [[location.id, location.name]]
                  : [],
              ),
            )}
          />
        </AccountFrame>
      </div>
    </SiteShell>
  );
}

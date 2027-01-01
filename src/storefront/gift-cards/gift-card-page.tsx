import {
  PageHead,
  pageCard,
  pageColumns,
  pageWrap,
} from "@/storefront/sections/page-head";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { botCheckKey } from "@/storefront/site/bot-check";
import { phoneLabel } from "@/storefront/site/location-lines";
import { GiftCardBalance } from "./gift-card-balance";
import { GiftCardShop } from "./gift-card-shop";

/** Buying a gift card by email, and asking what is left on one. */
export function GiftCardPage({
  site,
  purchase,
}: {
  site: Site;
  /** The purchase whose buyer comes back from their bank. */
  purchase?: string;
}) {
  const { location, giftCards } = site;
  const turnstileSiteKey = botCheckKey(site.restaurant);
  return (
    <SiteShell site={site}>
      <div className={pageWrap}>
        <PageHead eyebrow="Gift cards" title={`Give ${site.name}`}>
          The card arrives by email, never expires and has no fees.
          {site.locations.length > 1 && " It pays at every location."}
        </PageHead>
        <div className={pageColumns}>
          <div className={`${pageCard} flex-[1.5_1_400px]`}>
            <GiftCardShop
              locationId={location?.id}
              restaurant={site.name}
              offer={giftCards}
              purchase={purchase}
              phone={phoneLabel(location?.phone)}
              turnstileSiteKey={turnstileSiteKey}
            />
          </div>
          <div className={`${pageCard} flex-[1_1_300px]`}>
            <GiftCardBalance turnstileSiteKey={turnstileSiteKey} />
          </div>
        </div>
      </div>
    </SiteShell>
  );
}

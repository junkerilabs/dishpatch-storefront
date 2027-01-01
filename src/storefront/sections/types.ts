import type { ComponentType, ReactNode } from "react";
import type {
  ClientConfigResponse,
  Location,
  LocationSummary,
} from "@/api/generated/model";
import type { GiftCardOffer } from "@/storefront/gift-cards/gift-card-rules";
import type { SiteConfig, SiteSection } from "@/storefront/site/config";
import type { Theme } from "@/storefront/theme/schema";

/** Everything a part of the page is given to show. It fetches nothing else. */
export type Site = {
  config: SiteConfig;
  theme: Theme;
  restaurant: ClientConfigResponse;
  /** The restaurant's name, for headings and labels. */
  name: string;
  locations: LocationSummary[];
  /** The location this visit orders from. DS-28 adds the picker. */
  location: LocationSummary | undefined;
  /** That location in full: weekly hours, social links, preparation time. */
  details: Location | undefined;
  /** The site's location takes table bookings online. */
  reservations?: boolean;
  /** The gift cards that the site's location sells here, if any. */
  giftCards?: GiftCardOffer;
  /**
   * Nobody can order from the site's location, now or for later. The pages
   * then lead to the menu, not to an order.
   */
  ordersOff?: boolean;
  /** When the page was asked for. "Open now" is worked out from it. */
  now: Date;
};

export type SectionProps = { section: SiteSection; site: Site };
/**
 * A home page section. It may load what it shows, and returns null when it
 * has nothing to show, which leaves it off the page.
 */
export type SectionComponent = (
  props: SectionProps,
) => ReactNode | Promise<ReactNode>;

export type HeaderProps = {
  site: Site;
  /** The header sits on top of the home page's photo. */
  overPhoto?: boolean;
  /** Any page but the home page: a hairline closes the header off. */
  inner?: boolean;
};
export type TopProps = {
  site: Site;
  /** The top places the header itself, on its photo or above it. */
  Header: ComponentType<HeaderProps>;
};
export type FooterProps = { site: Site };

export type Registry = {
  sections: Partial<Record<SiteSection["type"], SectionComponent>>;
  headers: Record<SiteConfig["look"]["header"], ComponentType<HeaderProps>>;
  tops: Record<SiteConfig["look"]["top"], ComponentType<TopProps>>;
  footers: Record<SiteConfig["look"]["footer"], ComponentType<FooterProps>>;
};

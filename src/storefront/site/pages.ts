import type { Site } from "@/storefront/sections/types";

/**
 * The guest pages that exist in this version, by what they are for. A header
 * or footer shows a link only when its page is here, so nothing leads to a
 * page that is not built. Each story adds its page when it ships.
 */
export const pages: {
  home: string;
  menu: string;
  cart?: string;
  checkout?: string;
  signIn?: string;
  /** Creating an account: its own page, apart from signing in. */
  register?: string;
  forgotPassword?: string;
  account?: string;
  orders?: string;
  rewards?: string;
  contact?: string;
  /** Choosing which location to order from. */
  locate?: string;
  reserve?: string;
  giftCards?: string;
} = {
  home: "/",
  menu: "/menu",
  cart: "/cart",
  checkout: "/checkout",
  signIn: "/sign-in",
  register: "/register",
  forgotPassword: "/forgot-password",
  account: "/account",
  contact: "/contact",
  locate: "/locations",
  reserve: "/reserve",
  giftCards: "/gift-cards",
  orders: "/account/orders",
  rewards: "/account/rewards",
};

/** The id each home page section answers to, for the links that jump to it. */
export const sectionAnchors = {
  STORY: "story",
  REWARDS: "rewards",
  LOCATIONS: "locations",
} as const;

export type NavLink = { label: string; href: string };

/**
 * The main links. A section's link shows only while the owner has that
 * section switched on. Catering, careers and press have no page.
 */
export function navLinks(site: Site): NavLink[] {
  const on = (type: keyof typeof sectionAnchors) =>
    site.config.content.sections.some(
      (section) => section.type === type && section.enabled,
    );
  const links: (NavLink | false | undefined)[] = [
    { label: "Menu", href: pages.menu },
    on("STORY") && { label: "Our story", href: `/#${sectionAnchors.STORY}` },
    on("REWARDS") && { label: "Rewards", href: `/#${sectionAnchors.REWARDS}` },
    on("LOCATIONS") && {
      label: "Locations",
      href: `/#${sectionAnchors.LOCATIONS}`,
    },
    site.reservations && pages.reserve
      ? { label: "Reserve", href: pages.reserve }
      : undefined,
    site.giftCards && pages.giftCards
      ? { label: "Gift cards", href: pages.giftCards }
      : undefined,
    pages.contact ? { label: "Contact", href: pages.contact } : undefined,
  ];
  return links.filter((link): link is NavLink => Boolean(link));
}

/**
 * Where "add this dish" leads: the dish's sheet, on the page that holds it.
 * That is the menu, or the cart when the guest is on the cart's own page.
 */
export const dishHref = (dishId: string, on: string = pages.menu) =>
  `${on}?item=${encodeURIComponent(dishId)}`;

/** The menu, carrying an offer's code on to the cart and checkout. */
export const offerHref = (code: string | undefined) =>
  code ? `${pages.menu}?coupon=${encodeURIComponent(code)}` : pages.menu;

/** The dish's sheet, opened on a cart line to change it. */
export const lineHref = (dishId: string, lineKey: string, on?: string) =>
  `${dishHref(dishId, on)}&line=${encodeURIComponent(lineKey)}`;

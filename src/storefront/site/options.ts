import type { SiteFooter } from "@/api/generated/model/siteFooter";
import type { SiteHeader } from "@/api/generated/model/siteHeader";
import type { SiteMenu } from "@/api/generated/model/siteMenu";
import type { SiteSectionType } from "@/api/generated/model/siteSectionType";
import type { SiteTheme } from "@/api/generated/model/siteTheme";
import type { SiteTop } from "@/api/generated/model/siteTop";

/**
 * Every option the backend can name, as this version of the site knows it.
 * Each list is typed against the backend's own, so a name the backend adds
 * stops the build here until someone decides what the site does with it.
 */
const all = <T extends string>(names: Record<T, true>) =>
  Object.keys(names) as T[];

/** Themes the design source has. `theme/index.ts` says which can be drawn. */
export const knownThemes = all<SiteTheme>({
  HIMAL: true,
  CORNER: true,
  TABLE: true,
  MARQUEE: true,
  STACK: true,
  SMOKE: true,
  FORNO: true,
  COMAL: true,
  SAIGON: true,
  KAITO: true,
  TAMARIND: true,
  LANTERN: true,
  PANTRY: true,
  BAKEHOUSE: true,
  SPROUT: true,
  DETOUR: true,
  OLEA: true,
  TIFFIN: true,
  DUM: true,
  CHOWK: true,
});

export const headers = all<SiteHeader>({
  CLASSIC: true,
  CENTERED: true,
  INFO_STRIP: true,
  MINIMAL: true,
  FLOATING: true,
  OVER_PHOTO: true,
});

export const tops = all<SiteTop>({
  STILL_PHOTO: true,
  CHANGING_PHOTOS: true,
  SILENT_VIDEO: true,
});

export const footers = all<SiteFooter>({
  SIMPLE: true,
  COLUMNS: true,
  BIG_NAME: true,
  ORDER_BUTTON: true,
});

/** How the menu page is laid out. */
export const menus = all<SiteMenu>({
  CARDS_WITH_CART: true,
  PHOTO_GRID: true,
  SIDE_CATEGORIES: true,
  PRINTED_MENU: true,
});

export const sectionTypes = all<SiteSectionType>({
  FEATURED_DISHES: true,
  DISH_SPOTLIGHTS: true,
  OFFER: true,
  MOVING_STRIP: true,
  STORY: true,
  GALLERY: true,
  REWARDS: true,
  REVIEWS: true,
  FEATURING: true,
  QUESTIONS: true,
  LOCATIONS: true,
  CATERING: true,
  // An operator's block of HTML. The owner places it and cannot write it.
  HTML_BLOCK: true,
});

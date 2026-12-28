import type {
  SiteFooter,
  SiteHeader,
  SiteMenu,
  SiteTop,
} from "@/api/generated/model";
import type { ThemeName } from "./index";

/**
 * Each theme's own header, home page top, footer and menu page layout, as
 * its design boards show them. A restaurant gets these when its design names none, or names
 * one this version does not know. An operator's choice always wins.
 */
export const themeLooks: Record<
  ThemeName,
  { header: SiteHeader; top: SiteTop; footer: SiteFooter; menu: SiteMenu }
> = {
  HIMAL: {
    header: "FLOATING",
    top: "STILL_PHOTO",
    footer: "COLUMNS",
    menu: "PHOTO_GRID",
  },
  CORNER: {
    header: "INFO_STRIP",
    top: "STILL_PHOTO",
    footer: "COLUMNS",
    menu: "SIDE_CATEGORIES",
  },
  // Table's board has a centred footer, which is not one of the four.
  TABLE: {
    header: "CENTERED",
    top: "SILENT_VIDEO",
    footer: "SIMPLE",
    menu: "PRINTED_MENU",
  },
  // Marquee's and Smoke's boards put the logo outside a floating bar, which
  // is not one of the six headers. The floating header is the nearest.
  MARQUEE: {
    header: "FLOATING",
    top: "SILENT_VIDEO",
    footer: "BIG_NAME",
    menu: "CARDS_WITH_CART",
  },
  STACK: {
    header: "CLASSIC",
    top: "STILL_PHOTO",
    footer: "BIG_NAME",
    menu: "PHOTO_GRID",
  },
  SMOKE: {
    header: "FLOATING",
    top: "SILENT_VIDEO",
    footer: "BIG_NAME",
    menu: "SIDE_CATEGORIES",
  },
  FORNO: {
    header: "CENTERED",
    top: "STILL_PHOTO",
    footer: "ORDER_BUTTON",
    menu: "PHOTO_GRID",
  },
  COMAL: {
    header: "FLOATING",
    top: "CHANGING_PHOTOS",
    footer: "ORDER_BUTTON",
    menu: "CARDS_WITH_CART",
  },
  SAIGON: {
    header: "CLASSIC",
    top: "STILL_PHOTO",
    footer: "SIMPLE",
    menu: "PHOTO_GRID",
  },
  // Kaito's board has a centred footer, as Table's does.
  KAITO: {
    header: "MINIMAL",
    top: "STILL_PHOTO",
    footer: "SIMPLE",
    menu: "PRINTED_MENU",
  },
  TAMARIND: {
    header: "OVER_PHOTO",
    top: "STILL_PHOTO",
    footer: "COLUMNS",
    menu: "SIDE_CATEGORIES",
  },
  LANTERN: {
    header: "FLOATING",
    top: "STILL_PHOTO",
    footer: "ORDER_BUTTON",
    menu: "SIDE_CATEGORIES",
  },
  PANTRY: {
    header: "CLASSIC",
    top: "CHANGING_PHOTOS",
    footer: "COLUMNS",
    menu: "CARDS_WITH_CART",
  },
  BAKEHOUSE: {
    header: "INFO_STRIP",
    top: "STILL_PHOTO",
    footer: "COLUMNS",
    menu: "PHOTO_GRID",
  },
  SPROUT: {
    header: "FLOATING",
    top: "STILL_PHOTO",
    footer: "SIMPLE",
    menu: "CARDS_WITH_CART",
  },
  DETOUR: {
    header: "INFO_STRIP",
    top: "STILL_PHOTO",
    footer: "BIG_NAME",
    menu: "SIDE_CATEGORIES",
  },
  // Olea's board has a centred footer, as Table's does.
  OLEA: {
    header: "OVER_PHOTO",
    top: "CHANGING_PHOTOS",
    footer: "SIMPLE",
    menu: "CARDS_WITH_CART",
  },
};

/**
 * How the menu page is laid out: the operator's choice when the design names
 * one, the theme's own when it does not. The one place this is decided.
 */
export const menuLayoutOf = (look: {
  theme: ThemeName;
  menu?: SiteMenu;
}): SiteMenu => look.menu ?? themeLooks[look.theme].menu;

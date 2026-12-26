import type { SiteFooter, SiteHeader, SiteTop } from "@/api/generated/model";
import type { ThemeName } from "./index";

/**
 * Each theme's own header, home page top and footer, as its design board
 * shows them. A restaurant gets these when its design names none, or names
 * one this version does not know. An operator's choice always wins.
 */
export const themeLooks: Record<
  ThemeName,
  { header: SiteHeader; top: SiteTop; footer: SiteFooter }
> = {
  HIMAL: { header: "FLOATING", top: "STILL_PHOTO", footer: "COLUMNS" },
  CORNER: { header: "INFO_STRIP", top: "STILL_PHOTO", footer: "COLUMNS" },
  // Table's board has a centred footer, which is not one of the four.
  TABLE: { header: "CENTERED", top: "SILENT_VIDEO", footer: "SIMPLE" },
  // Marquee's and Smoke's boards put the logo outside a floating bar, which
  // is not one of the six headers. The floating header is the nearest.
  MARQUEE: { header: "FLOATING", top: "SILENT_VIDEO", footer: "BIG_NAME" },
  STACK: { header: "CLASSIC", top: "STILL_PHOTO", footer: "BIG_NAME" },
  SMOKE: { header: "FLOATING", top: "SILENT_VIDEO", footer: "BIG_NAME" },
  FORNO: { header: "CENTERED", top: "STILL_PHOTO", footer: "ORDER_BUTTON" },
  COMAL: { header: "FLOATING", top: "CHANGING_PHOTOS", footer: "ORDER_BUTTON" },
  SAIGON: { header: "CLASSIC", top: "STILL_PHOTO", footer: "SIMPLE" },
  // Kaito's board has a centred footer, as Table's does.
  KAITO: { header: "MINIMAL", top: "STILL_PHOTO", footer: "SIMPLE" },
  TAMARIND: { header: "OVER_PHOTO", top: "STILL_PHOTO", footer: "COLUMNS" },
  LANTERN: { header: "FLOATING", top: "STILL_PHOTO", footer: "ORDER_BUTTON" },
  PANTRY: { header: "CLASSIC", top: "CHANGING_PHOTOS", footer: "COLUMNS" },
  BAKEHOUSE: { header: "INFO_STRIP", top: "STILL_PHOTO", footer: "COLUMNS" },
  SPROUT: { header: "FLOATING", top: "STILL_PHOTO", footer: "SIMPLE" },
  DETOUR: { header: "INFO_STRIP", top: "STILL_PHOTO", footer: "BIG_NAME" },
  // Olea's board has a centred footer, as Table's does.
  OLEA: { header: "OVER_PHOTO", top: "CHANGING_PHOTOS", footer: "SIMPLE" },
};

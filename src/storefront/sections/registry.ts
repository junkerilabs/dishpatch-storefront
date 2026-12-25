import { PlainFooter, PlainHeader, PlainSection, PlainTop } from "./plain";
import type { Registry } from "./types";

/**
 * Which component draws each option the site config can name. Adding a
 * section, header, top or footer is one entry here and one component.
 * The Catering section has no entry until catering screens are decided, so
 * it stays off the page whatever the config says.
 */
export const registry: Registry = {
  sections: {
    FEATURED_DISHES: PlainSection,
    DISH_SPOTLIGHTS: PlainSection,
    OFFER: PlainSection,
    MOVING_STRIP: PlainSection,
    STORY: PlainSection,
    GALLERY: PlainSection,
    REWARDS: PlainSection,
    REVIEWS: PlainSection,
    FEATURING: PlainSection,
    QUESTIONS: PlainSection,
    LOCATIONS: PlainSection,
  },
  headers: {
    CLASSIC: PlainHeader,
    CENTERED: PlainHeader,
    INFO_STRIP: PlainHeader,
    MINIMAL: PlainHeader,
    FLOATING: PlainHeader,
    OVER_PHOTO: PlainHeader,
  },
  tops: {
    STILL_PHOTO: PlainTop,
    CHANGING_PHOTOS: PlainTop,
    SILENT_VIDEO: PlainTop,
  },
  footers: {
    SIMPLE: PlainFooter,
    COLUMNS: PlainFooter,
    BIG_NAME: PlainFooter,
    ORDER_BUTTON: PlainFooter,
  },
};

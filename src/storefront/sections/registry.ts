import {
  BigNameFooter,
  ColumnsFooter,
  OrderButtonFooter,
  SimpleFooter,
} from "./footers";
import {
  CenteredHeader,
  ClassicHeader,
  FloatingHeader,
  InfoStripHeader,
  MinimalHeader,
  OverPhotoHeader,
} from "./headers";
import { HtmlBlockSection } from "./html-block";
import {
  FeaturingSection,
  GallerySection,
  LocationsSection,
  QuestionsSection,
  ReviewsSection,
  RewardsSection,
  StorySection,
} from "./info";
import {
  DishSpotlightsSection,
  FeaturedDishesSection,
  MovingStripSection,
  OfferSection,
} from "./menu";
import { ChangingPhotosTop, SilentVideoTop, StillPhotoTop } from "./tops";
import type { Registry } from "./types";

/**
 * Which component draws each option the site config can name. Adding a
 * section, header, top or footer is one entry here and one component.
 * The Catering section has no entry until catering screens are decided, so
 * it stays off the page whatever the config says.
 */
export const registry: Registry = {
  sections: {
    FEATURED_DISHES: FeaturedDishesSection,
    DISH_SPOTLIGHTS: DishSpotlightsSection,
    OFFER: OfferSection,
    MOVING_STRIP: MovingStripSection,
    STORY: StorySection,
    GALLERY: GallerySection,
    REWARDS: RewardsSection,
    REVIEWS: ReviewsSection,
    FEATURING: FeaturingSection,
    QUESTIONS: QuestionsSection,
    LOCATIONS: LocationsSection,
    HTML_BLOCK: HtmlBlockSection,
  },
  headers: {
    CLASSIC: ClassicHeader,
    CENTERED: CenteredHeader,
    INFO_STRIP: InfoStripHeader,
    MINIMAL: MinimalHeader,
    FLOATING: FloatingHeader,
    OVER_PHOTO: OverPhotoHeader,
  },
  tops: {
    STILL_PHOTO: StillPhotoTop,
    CHANGING_PHOTOS: ChangingPhotosTop,
    SILENT_VIDEO: SilentVideoTop,
  },
  footers: {
    SIMPLE: SimpleFooter,
    COLUMNS: ColumnsFooter,
    BIG_NAME: BigNameFooter,
    ORDER_BUTTON: OrderButtonFooter,
  },
};

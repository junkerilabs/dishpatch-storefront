import { notFound } from "next/navigation";
import {
  FeaturingSection,
  GallerySection,
  LocationsView,
  QuestionsSection,
  ReviewsView,
  RewardsView,
  StorySection,
} from "@/storefront/sections/info";
import type { SiteSection } from "@/storefront/site/config";
import {
  detailsFixture,
  reviewsFixture,
  siteFixture,
} from "@/storefront/site/site-fixture";
import { isThemeName } from "@/storefront/theme";

const section = (
  type: SiteSection["type"],
  rest: Partial<SiteSection> = {},
): SiteSection => ({ type, enabled: true, items: [], ...rest });
const photo = (n: number) => `/reference/photo-${n}.svg`;

/** The home page's story, review and information sections in one theme. */
export default async function InfoSectionsPage({
  params,
}: {
  params: Promise<{ theme: string }>;
}) {
  const theme = (await params).theme.toUpperCase();
  if (!isThemeName(theme)) notFound();
  const site = await siteFixture(theme);

  return (
    <main className="grid grid-cols-[minmax(0,1fr)] pb-12">
      <h1 className="sf-wrap sf-h m-0 py-8 text-(length:--sf-h2)">
        Information sections in {site.theme.name}
      </h1>
      <FeaturingSection
        site={site}
        section={section("FEATURING", {
          items: [
            { title: "Sample badge one" },
            { title: "Sample badge two" },
            { title: "Sample badge three" },
          ],
        })}
      />
      <StorySection
        site={site}
        section={section("STORY", {
          heading: "A sample heading for the story",
          text: "A sample paragraph the owner writes about how the restaurant started and what it cooks.",
          imageUrl: photo(4),
        })}
      />
      <RewardsView
        site={site}
        section={section("REWARDS")}
        lines={[
          "Earn 1 point for every $1 you spend.",
          "100 points take $5.00 off an order.",
        ]}
      />
      <GallerySection
        site={site}
        section={section("GALLERY", {
          items: [1, 2, 3].map((n) => ({ imageUrl: photo(n) })),
        })}
      />
      <ReviewsView section={section("REVIEWS")} reviews={reviewsFixture} />
      <QuestionsSection
        site={site}
        section={section("QUESTIONS", {
          items: [
            { title: "A sample question?", text: "A sample answer." },
            { title: "A second sample question?", text: "A second answer." },
          ],
        })}
      />
      <LocationsView
        site={site}
        section={section("LOCATIONS")}
        details={new Map([[site.location?.id ?? "", detailsFixture]])}
      />
    </main>
  );
}

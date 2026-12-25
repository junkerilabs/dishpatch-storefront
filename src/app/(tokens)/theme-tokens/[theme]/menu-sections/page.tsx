import { notFound } from "next/navigation";
import {
  DishSpotlightsView,
  FeaturedDishesView,
  MovingStripSection,
  OfferSection,
} from "@/storefront/sections/menu";
import type { SiteSection } from "@/storefront/site/config";
import { dishesFixture, siteFixture } from "@/storefront/site/site-fixture";
import { isThemeName } from "@/storefront/theme";

const section = (
  type: SiteSection["type"],
  rest: Partial<SiteSection>,
): SiteSection => ({ type, enabled: true, items: [], ...rest });

/** The home page's menu and offer sections in one theme. */
export default async function MenuSectionsPage({
  params,
}: {
  params: Promise<{ theme: string }>;
}) {
  const theme = (await params).theme.toUpperCase();
  if (!isThemeName(theme)) notFound();
  const site = await siteFixture(theme);
  const ids = [...dishesFixture.keys()];
  const photo = (n: number) => `/reference/photo-${n}.svg`;

  return (
    <main className="grid grid-cols-[minmax(0,1fr)] pb-12">
      <h1 className="sf-wrap sf-h m-0 py-8 text-(length:--sf-h2)">
        Menu sections in {site.theme.name}
      </h1>
      <MovingStripSection
        site={site}
        section={section("MOVING_STRIP", {
          items: [
            { title: "Cooked to order" },
            { title: "Sauces made here" },
            { title: "Ready when you arrive" },
          ],
        })}
      />
      <FeaturedDishesView
        theme={site.theme}
        dishes={dishesFixture}
        section={section("FEATURED_DISHES", {
          heading: "Most ordered",
          items: ids.map((menuItemId) => ({ menuItemId })),
        })}
      />
      <DishSpotlightsView
        theme={site.theme}
        dishes={dishesFixture}
        section={section("DISH_SPOTLIGHTS", {
          items: [
            {
              menuItemId: ids[0],
              title: "The one everybody orders",
              text: "A sample line about this dish, written by the owner.",
              imageUrl: photo(1),
            },
            { menuItemId: ids[2], imageUrl: photo(3) },
          ],
        })}
      />
      <OfferSection
        site={site}
        section={section("OFFER", {
          heading: "A sample offer for this week",
          text: "A sample line that says what the offer is and when it runs.",
          couponCode: "SAMPLE10",
          imageUrl: photo(2),
        })}
      />
    </main>
  );
}

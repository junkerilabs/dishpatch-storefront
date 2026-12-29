import { notFound } from "next/navigation";
import { registry } from "@/storefront/sections/registry";
import { tops } from "@/storefront/site/options";
import { siteFixture } from "@/storefront/site/site-fixture";
import { isThemeName } from "@/storefront/theme";

const names: Record<(typeof tops)[number], string> = {
  STILL_PHOTO: "Still photo",
  CHANGING_PHOTOS: "Photos that change",
  SILENT_VIDEO: "Silent video",
};
const photos = [1, 2, 3, 4].map((n) => `/reference/photo-${n}.svg`);

/** Each home page top in one theme, and the top with no photo at all. */
export default async function TopsPage({
  params,
}: {
  params: Promise<{ theme: string }>;
}) {
  const theme = (await params).theme.toUpperCase();
  if (!isThemeName(theme)) notFound();
  const content = {
    heading: "Cooked to order, every day",
    text: "Order for pickup and it is ready when you arrive.",
  };
  const withPhotos = await siteFixture(theme, {
    content: {
      // No video file ships with the site, so the video top shows its still
      // first picture and a Play button here.
      top: { ...content, imageUrls: photos, videoUrl: "/reference/none.mp4" },
    },
  });
  const noPhotos = await siteFixture(theme, {
    content: { top: { ...content, imageUrls: [] } },
  });
  const Header = registry.headers[withPhotos.config.look.header];

  return (
    <main className="grid grid-cols-[minmax(0,1fr)] gap-12 pb-12">
      {tops.map((option) => {
        const Top = registry.tops[option];
        return (
          <section key={option} aria-label={names[option]} data-testid={option}>
            <p className="sf-wrap sf-eb py-3 text-quiet">{names[option]}</p>
            <Top site={withPhotos} Header={Header} />
          </section>
        );
      })}
      <section aria-label="No photo yet" data-testid="NO_PHOTO">
        <p className="sf-wrap sf-eb py-3 text-quiet">No photo yet</p>
        {(() => {
          const Top = registry.tops.STILL_PHOTO;
          return <Top site={noPhotos} Header={Header} />;
        })()}
      </section>
    </main>
  );
}

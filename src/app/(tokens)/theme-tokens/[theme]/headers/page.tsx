import { notFound } from "next/navigation";
import { registry } from "@/storefront/sections/registry";
import { headers } from "@/storefront/site/options";
import { siteFixture } from "@/storefront/site/site-fixture";
import { isThemeName } from "@/storefront/theme";

const names: Record<(typeof headers)[number], string> = {
  CLASSIC: "Classic",
  CENTERED: "Centered",
  INFO_STRIP: "Info strip",
  MINIMAL: "Minimal",
  FLOATING: "Floating",
  OVER_PHOTO: "Over the photo",
};

/** Every header option in one theme, on the page and on a photo. */
export default async function HeadersPage({
  params,
}: {
  params: Promise<{ theme: string }>;
}) {
  const theme = (await params).theme.toUpperCase();
  if (!isThemeName(theme)) notFound();
  const site = await siteFixture(theme);

  return (
    <main className="grid grid-cols-[minmax(0,1fr)] gap-10 py-8">
      <h1 className="sf-wrap sf-h m-0 text-(length:--sf-h2)">
        Headers in {site.theme.name}
      </h1>
      {headers.map((option) => {
        const Header = registry.headers[option];
        return (
          <section
            key={option}
            aria-label={names[option]}
            className="grid grid-cols-[minmax(0,1fr)] gap-3"
          >
            <h2 className="sf-wrap sf-eb text-quiet">{names[option]}</h2>
            <div className="border-line border-y" data-testid={option}>
              <Header site={site} inner />
            </div>
            {/* A stand-in for the top photo: light at the top, where a header
                is hardest to read. */}
            <div
              className="min-h-56 bg-[linear-gradient(180deg,#F4EFE6_0%,#C9B79C_45%,#3A2A20_100%)]"
              data-testid={`${option}-photo`}
            >
              <Header site={site} overPhoto />
            </div>
          </section>
        );
      })}
    </main>
  );
}

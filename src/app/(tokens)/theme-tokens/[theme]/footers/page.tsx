import { notFound } from "next/navigation";
import { registry } from "@/storefront/sections/registry";
import { footers } from "@/storefront/site/options";
import { siteFixture } from "@/storefront/site/site-fixture";
import { isThemeName } from "@/storefront/theme";

const names: Record<(typeof footers)[number], string> = {
  SIMPLE: "Simple",
  COLUMNS: "Columns",
  BIG_NAME: "Big name",
  ORDER_BUTTON: "With order button",
};

/** Every footer option in one theme. */
export default async function FootersPage({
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
        Footers in {site.theme.name}
      </h1>
      {footers.map((option) => {
        const Footer = registry.footers[option];
        return (
          <section key={option} aria-label={names[option]} data-testid={option}>
            <p className="sf-wrap sf-eb pb-3 text-quiet">{names[option]}</p>
            <div className="sf-band-bottom" aria-hidden="true" />
            <Footer site={site} />
          </section>
        );
      })}
    </main>
  );
}

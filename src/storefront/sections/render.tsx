import { Fragment, type ReactNode, Suspense } from "react";
import { Announcements } from "@/storefront/announce/announcements";
import { CartLocationProvider } from "@/storefront/site/cart-location";
import { SessionStart } from "@/storefront/site/session-start";
import { LegalFooter, PhoneOrderBar } from "./footers";
import { registry as builtIn } from "./registry";
import { SectionBoundary } from "./section-boundary";
import type { Registry, Site } from "./types";

type Options = {
  registry?: Registry;
  report?: (problem: string) => void;
};
const warn = (problem: string) => console.warn(`Home page: ${problem}`);

/**
 * The home page's sections, in the owner's order. One that is switched off,
 * has no component, has nothing to show or fails is left out, and the
 * others still show.
 */
export async function renderSections(
  site: Site,
  { registry = builtIn, report = warn }: Options = {},
): Promise<ReactNode[]> {
  const drawn = await Promise.all(
    site.config.content.sections.map(async (section, index) => {
      if (!section.enabled) return null;
      const Section = registry.sections[section.type];
      if (!Section) {
        report(`no component for section ${section.type}, left out`);
        return null;
      }
      try {
        // Called here, not by React, so a failure while it loads its data
        // costs this section alone.
        const content = await Section({ section, site });
        if (content === null || content === undefined || content === false)
          return null;
        return (
          // A config may hold the same section type twice.
          // biome-ignore lint/suspicious/noArrayIndexKey: the order is the identity
          <SectionBoundary key={`${section.type}-${index}`} name={section.type}>
            <Suspense fallback={null}>{content}</Suspense>
          </SectionBoundary>
        );
      } catch (error) {
        report(`section ${section.type} failed and was left out: ${error}`);
        return null;
      }
    }),
  );
  return drawn.filter((element) => element !== null);
}

/**
 * The frame every guest page shares: the theme's band, the header the
 * operator picked, the page, and the footer.
 */
export function SiteShell({
  site,
  header = true,
  own,
  footer = "site",
  orderBar = false,
  registry = builtIn,
  children,
}: {
  site: Site;
  /** The home page draws the header itself, inside its top. */
  header?: boolean;
  /**
   * A page with a header and footer of its own, in place of the site's:
   * checkout keeps the guest on the order, with no menu of links to leave by.
   */
  own?: { header: ReactNode; footer: ReactNode };
  /**
   * "order" is the tracking page: the site's footer, and the legal line
   * alone once the order is cancelled, as on the boards.
   */
  footer?: "site" | "order";
  /** The phone's Start order bar, on the pages for looking round. */
  orderBar?: boolean;
  registry?: Registry;
  children: ReactNode;
}) {
  const { look } = site.config;
  const Header = registry.headers[look.header];
  const Footer = registry.footers[look.footer];
  return (
    <CartLocationProvider locationId={site.location?.id}>
      <SessionStart />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-button focus:bg-card focus:px-4 focus:py-2 focus:font-semibold"
      >
        Skip to the page
      </a>
      <Announcements
        locationId={site.location?.id}
        timeZone={site.location?.timeZone}
      />
      <div className="sf-band-top" aria-hidden="true" />
      {own ? own.header : header && <Header site={site} inner />}
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      {own ? (
        own.footer
      ) : (
        <div className={footer === "order" ? "sf-foot-site" : "contents"}>
          <div className="sf-band-bottom" aria-hidden="true" />
          <Footer site={site} />
        </div>
      )}
      {footer === "order" && (
        <div className="sf-foot-legal">
          <LegalFooter site={site} />
        </div>
      )}
      {orderBar && <PhoneOrderBar site={site} />}
    </CartLocationProvider>
  );
}

/** The home page: the top the operator picked, then the owner's sections. */
export async function HomePage({
  site,
  registry = builtIn,
  report,
}: { site: Site } & Options) {
  const { look } = site.config;
  const Header = registry.headers[look.header];
  const Top = registry.tops[look.top];
  const sections = await renderSections(site, { registry, report });
  return (
    <SiteShell site={site} header={false} registry={registry} orderBar>
      <Top site={site} Header={Header} />
      {sections.map((section, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the order is the identity
        <Fragment key={index}>{section}</Fragment>
      ))}
    </SiteShell>
  );
}

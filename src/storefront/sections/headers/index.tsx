import type { ReactNode } from "react";
import {
  addressLine,
  mapHref,
  openLine,
  phoneLabel,
} from "@/storefront/site/location-lines";
import { navLinks, pages } from "@/storefront/site/pages";
import { Icon } from "../icons";
import type { HeaderProps, Site } from "../types";
import { type ActionsProps, HeaderActions } from "./header-actions";

const row = "flex items-center justify-between gap-x-7 gap-y-3 py-4";

/** The restaurant's logo, or its name in the theme's display type. */
export function Logo({
  site,
  className = "",
}: {
  site: Site;
  className?: string;
}) {
  const logo = site.restaurant.branding?.logoUrl;
  return (
    <a
      href={pages.home}
      className={`sf-h sf-logo ${className}`}
      aria-label={logo ? `${site.name}, home` : undefined}
    >
      {logo ? (
        // biome-ignore lint/performance/noImgElement: the logo's size is unknown, and it comes from the backend's own storage
        <img src={logo} alt="" className="block h-[1.6em] w-auto" />
      ) : (
        site.name
      )}
    </a>
  );
}

function Nav({ site, className = "" }: { site: Site; className?: string }) {
  return (
    <nav
      aria-label="Main"
      className={`phone:hidden flex gap-[26px] font-semibold text-[15px] ${className}`}
    >
      {navLinks(site).map(({ label, href }) => (
        <a key={href} href={href} className="no-underline">
          {label}
        </a>
      ))}
    </nav>
  );
}

function actions(site: Site, extra: Partial<ActionsProps> = {}): ReactNode {
  return (
    <HeaderActions
      links={navLinks(site)}
      name={site.name}
      menuHref={pages.menu}
      cartHref={pages.cart}
      signInHref={pages.signIn}
      accountHref={pages.account}
      openText={openLine(site.location, site.now)?.text}
      {...extra}
    />
  );
}

/** The top photo exists, so a header may sit on it. */
const hasPhoto = ({ config }: Site) =>
  config.content.top.imageUrls.length > 0 ||
  config.content.top.videoUrl !== undefined;

/**
 * On a photo the header's text is white and its outlines are pale. A dark
 * fade behind it keeps the text readable when the photo is light.
 */
const onPhoto =
  "relative text-white [--nl:#FFFFFF80] bg-[linear-gradient(180deg,#000000C7_0%,#00000080_55%,#00000000_100%)] pb-10";
const under = (inner?: boolean) => (inner ? "border-line border-b" : "");

/** Logo, links, actions. */
export function ClassicHeader({ site, overPhoto, inner }: HeaderProps) {
  return (
    <header
      className={`sf-wrap ${row} ${overPhoto ? onPhoto : under(inner)}`}
      data-header="classic"
    >
      <Logo site={site} />
      <Nav site={site} />
      {actions(site)}
    </header>
  );
}

/** Links, the logo in the middle, actions. */
export function CenteredHeader({ site, overPhoto, inner }: HeaderProps) {
  return (
    <header
      className={`sf-wrap ${row} ${overPhoto ? onPhoto : under(inner)}`}
      data-header="centered"
    >
      <Nav site={site} className="flex-1" />
      <Logo site={site} />
      <div className="flex flex-1 justify-end">{actions(site)}</div>
    </header>
  );
}

/** A dark strip with the hours, address and phone, above the classic bar. */
export function InfoStripHeader(props: HeaderProps) {
  const { site } = props;
  const { location, locations } = site;
  const open = openLine(location, site.now);
  const address = addressLine(location);
  const map = mapHref(location);
  return (
    <>
      <div
        className="bg-ink font-semibold text-[14px] text-page"
        data-header="info-strip"
      >
        <div className="sf-wrap flex min-h-10 flex-wrap items-center justify-between gap-x-6 gap-y-1">
          {open ? (
            <span className={open.open ? "sf-open" : "sf-open sf-closed"}>
              {open.text}
            </span>
          ) : (
            <span />
          )}
          <span className="phone:hidden flex items-center gap-6">
            {address && map && (
              <a
                href={map}
                className="inline-flex items-center gap-1.5 no-underline"
              >
                <Icon name="pin" size={16} />
                {/* One location needs no name. */}
                {locations.length > 1 && location?.name
                  ? `${location.name} · ${address}`
                  : address}
              </a>
            )}
            {location?.phone && (
              <a
                href={`tel:${location.phone}`}
                className="inline-flex items-center gap-1.5 no-underline"
              >
                <Icon name="tel" size={16} />
                {phoneLabel(location.phone)}
              </a>
            )}
          </span>
        </div>
      </div>
      <ClassicHeader {...props} />
    </>
  );
}

/** The logo and one Menu button. The links live behind the menu button. */
export function MinimalHeader({ site, overPhoto, inner }: HeaderProps) {
  return (
    <header
      className={`sf-wrap ${row} ${overPhoto ? onPhoto : under(inner)}`}
      data-header="minimal"
    >
      <Logo site={site} />
      <div className="flex items-center gap-2">
        <a
          href={pages.menu}
          className="phone:hidden inline-flex min-h-[46px] items-center rounded-full border border-[color:var(--nl,var(--sf-line))] px-5 font-semibold text-[15px] no-underline"
        >
          Menu
        </a>
        {actions(site, { menuAlways: true })}
      </div>
    </header>
  );
}

/** A rounded bar that floats on the page, or on the photo. */
export function FloatingHeader({ site, overPhoto, inner }: HeaderProps) {
  return (
    <header
      className={`px-[clamp(12px,2.4cqi,28px)] pt-3.5 ${inner ? "pb-3.5" : ""} ${overPhoto ? "relative" : ""}`}
      data-header="floating"
    >
      <div className="flex items-center justify-between gap-x-7 gap-y-3 rounded-[calc(var(--sf-rb)+10px)] border border-line bg-card py-2 pr-2 pl-[clamp(14px,2.2cqi,26px)] text-ink shadow-[0_10px_28px_#0000001F]">
        <Logo site={site} />
        <Nav site={site} />
        {actions(site)}
      </div>
    </header>
  );
}

/**
 * See-through, with white text, on the home page's photo. Anywhere without a
 * photo it is the classic header.
 */
export function OverPhotoHeader(props: HeaderProps) {
  const over = Boolean(props.overPhoto) && hasPhoto(props.site);
  return (
    <div data-header={over ? "over-photo" : undefined} className="contents">
      <ClassicHeader {...props} overPhoto={over} />
    </div>
  );
}

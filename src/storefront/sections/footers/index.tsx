import { type CSSProperties, Fragment, type ReactNode } from "react";
import { poweredBy } from "@/lib/platform";
import { appStores } from "@/storefront/site/app-links";
import {
  addressLine,
  hoursLines,
  mapHref,
  openLine,
  phoneLabel,
  socialLinks,
} from "@/storefront/site/location-lines";
import { navLinks, pages } from "@/storefront/site/pages";
import { Logo } from "../headers";
import type { FooterProps, Site } from "../types";

const safe = (url: string | undefined) =>
  url && /^https:\/\/[^\s/?#]/.test(url) ? url : undefined;

/** © the restaurant, its own terms and privacy pages, and the platform. */
function Legal({ site }: { site: Site }) {
  const privacy = safe(site.restaurant.legal?.privacyUrl);
  const terms = safe(site.restaurant.legal?.termsUrl);
  return (
    <p className="m-0 text-[14px] opacity-75">
      © {site.name}
      {privacy && (
        <>
          {" · "}
          <a href={privacy} className="underline">
            Privacy
          </a>
        </>
      )}
      {terms && (
        <>
          {" · "}
          <a href={terms} className="underline">
            Terms
          </a>
        </>
      )}
      {" · "}
      {poweredBy}
    </p>
  );
}

function Social({ site }: { site: Site }) {
  const links = socialLinks(site.details?.socialLinks);
  if (links.length === 0) return null;
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 font-semibold text-[15px]">
      {links.map(({ label, href }) => (
        <li key={label}>
          <a href={href} rel="noopener noreferrer" className="underline">
            {label}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Where to get the restaurant's own app, once a store has it. */
function GetTheApp({ site }: { site: Site }) {
  const stores = appStores(site.restaurant);
  if (stores.length === 0) return null;
  return (
    <p className="m-0 text-[14px] opacity-75">
      Get the app:{" "}
      {stores.map(({ label, href }, index) => (
        <Fragment key={label}>
          {index > 0 && " · "}
          <a href={href} rel="noopener noreferrer" className="underline">
            {label}
          </a>
        </Fragment>
      ))}
    </p>
  );
}

/** The address opens the map and the phone number dials. */
function Contact({ site }: { site: Site }) {
  const address = addressLine(site.location);
  const map = mapHref(site.location);
  const phone = site.location?.phone;
  if (!address && !phone) return null;
  return (
    // A finger needs 24 px to hit a link, so each line is that high.
    <p className="m-0 text-[15px] leading-6 [&>a]:inline-block">
      {address && map && <a href={map}>{address}</a>}
      {address && phone && <br />}
      {phone && <a href={`tel:${phone}`}>{phoneLabel(phone)}</a>}
    </p>
  );
}

function OpenNow({ site }: { site: Site }) {
  const open = openLine(site.location, site.now);
  if (!open) return null;
  return (
    <span className={open.open ? "sf-open" : "sf-open sf-closed"}>
      {open.text}
    </span>
  );
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="sf-eb opacity-70">{title}</h2>
      {children}
    </div>
  );
}

/** Explore, Hours and Visit. A column with nothing in it is left out. */
function Columns({ site, contact }: { site: Site; contact: boolean }) {
  const links = navLinks(site);
  const hours = hoursLines(site.details?.weeklyHours);
  const list = "mt-3 mb-0 grid list-none gap-2 p-0 font-semibold text-[15px]";
  return (
    <div className="grid flex-[2_1_400px] grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-5 gap-y-6">
      <Column title="Explore">
        <ul className={list}>
          {links.map(({ label, href }) => (
            <li key={href}>
              <a href={href} className="no-underline">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </Column>
      {hours.length > 0 && (
        <Column title="Hours">
          <dl className="mt-3 mb-0 grid gap-2 text-[15px]">
            {hours.map(({ days, hours: time }) => (
              <div key={days}>
                <dt className="font-semibold">{days}</dt>
                <dd className="m-0 opacity-80">{time}</dd>
              </div>
            ))}
          </dl>
        </Column>
      )}
      {contact && (addressLine(site.location) || site.location?.phone) && (
        <Column title="Visit">
          <div className="mt-3 grid gap-2">
            <Contact site={site} />
            <OpenNow site={site} />
          </div>
        </Column>
      )}
    </div>
  );
}

function Bottom({ site, className = "" }: { site: Site; className?: string }) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-3 ${className}`}
    >
      <Legal site={site} />
      <GetTheApp site={site} />
      <Social site={site} />
    </div>
  );
}

/** The Simple footer as some themes draw it: everything centred. */
function CenteredFooter({ site }: FooterProps) {
  const address = addressLine(site.location);
  const map = mapHref(site.location);
  const phone = site.location?.phone;
  return (
    <footer
      className="sf-wrap flex flex-col items-center gap-5 border-line border-t pt-14 pb-8 text-center"
      data-footer="simple"
    >
      <Logo site={site} className="!text-[clamp(26px,3.6cqi,44px)]" />
      {(address || phone) && (
        <p className="m-0 text-[15px]">
          {address && map && <a href={map}>{address}</a>}
          {address && phone && " · "}
          {phone && <a href={`tel:${phone}`}>{phoneLabel(phone)}</a>}
        </p>
      )}
      <nav
        aria-label="Footer"
        className="flex flex-wrap justify-center gap-x-7 gap-y-2 font-semibold text-[15px]"
      >
        {navLinks(site).map(({ label, href }) => (
          <a key={href} href={href} className="underline">
            {label}
          </a>
        ))}
      </nav>
      <Bottom
        site={site}
        className="mt-3 w-full border-line border-t pt-5 text-left"
      />
    </footer>
  );
}

/** The logo, the main links, and the legal line. */
export function SimpleFooter({ site }: FooterProps) {
  if (site.theme.layout.simpleFooter === "centered")
    return <CenteredFooter site={site} />;
  return (
    <footer
      className="sf-wrap flex flex-wrap justify-between gap-x-14 gap-y-7 border-line border-t py-10"
      data-footer="simple"
    >
      <div className="grid flex-[1_1_240px] content-start gap-2.5">
        <Logo site={site} />
        <Contact site={site} />
      </div>
      <nav
        aria-label="Footer"
        className="grid grid-cols-[repeat(2,minmax(120px,auto))] content-start gap-x-10 gap-y-2 font-semibold text-[15px]"
      >
        {navLinks(site).map(({ label, href }) => (
          <a key={href} href={href} className="underline">
            {label}
          </a>
        ))}
      </nav>
      <Bottom site={site} className="flex-[1_1_100%]" />
    </footer>
  );
}

/** The logo and address beside columns of links and hours. */
export function ColumnsFooter({ site }: FooterProps) {
  return (
    <footer
      className="sf-wrap border-line border-t pt-12 pb-7"
      data-footer="columns"
    >
      <div className="flex flex-wrap gap-x-14 gap-y-8">
        <div className="grid flex-[1_1_260px] content-start gap-2.5">
          <Logo site={site} />
          <Contact site={site} />
          <OpenNow site={site} />
        </div>
        <Columns site={site} contact={false} />
      </div>
      <Bottom site={site} className="mt-9 border-line border-t pt-5" />
    </footer>
  );
}

/**
 * Dark, with the restaurant's name as large as the page. A long name is set
 * smaller so that it still fits the width.
 */
export function BigNameFooter({ site }: FooterProps) {
  return (
    <footer className="overflow-hidden bg-ink text-page" data-footer="big-name">
      <div className="sf-wrap flex flex-wrap items-start justify-between gap-x-14 gap-y-6 pt-10">
        <Columns site={site} contact />
      </div>
      <p
        aria-hidden="true"
        className="sf-h pointer-events-none mt-[clamp(20px,3cqi,40px)] mb-0 whitespace-nowrap px-[clamp(20px,4.4cqi,56px)] text-[clamp(28px,min(17cqi,calc(90cqi/var(--letters)/var(--sf-letter-w))),230px)] leading-[0.9]"
        style={{ "--letters": Math.max(site.name.length, 1) } as CSSProperties}
      >
        {site.name}
      </p>
      <Bottom site={site} className="sf-wrap pt-5 pb-7" />
    </footer>
  );
}

/**
 * The legal line alone, for a page about one order: nothing there sends the
 * guest off to browse.
 */
export function LegalFooter({ site }: FooterProps) {
  return (
    <footer className="sf-wrap border-line border-t py-5" data-footer="legal">
      <Legal site={site} />
    </footer>
  );
}

/**
 * On a phone the header has no Order button: a bar at the foot of the
 * screen starts the order instead, on the pages that are for looking round.
 */
export function PhoneOrderBar({ site }: FooterProps) {
  const minutes = site.details?.preparationMinutes;
  const pickup = site.location?.acceptsPickup === true && !site.ordersOff;
  return (
    // A landmark of its own: it sits outside the page's main and footer.
    <nav
      aria-label={site.ordersOff ? "The menu" : "Start an order"}
      className="desk:hidden sticky bottom-0 z-10 border-line border-t bg-page px-3.5 py-2.5"
      data-order-bar
    >
      <a className="sf-btn sf-btn-p w-full justify-between" href={pages.menu}>
        <span>{site.ordersOff ? "View the menu" : "Start order"}</span>
        {pickup && minutes !== undefined && (
          <span className="font-medium">Pickup · {minutes} min</span>
        )}
      </a>
    </nav>
  );
}

/** A band that asks for the order, above the columns. */
export function OrderButtonFooter({ site }: FooterProps) {
  const { location, ordersOff } = site;
  const minutes = site.details?.preparationMinutes;
  const pickup = location?.acceptsPickup === true && !ordersOff;
  const delivery = location?.acceptsDelivery === true && !ordersOff;
  return (
    <footer
      className="sf-wrap pt-[clamp(24px,3.6cqi,48px)] pb-7"
      data-footer="order-button"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5 rounded-panel bg-brand p-[clamp(24px,4cqi,52px)] text-on-brand">
        <div className="min-w-0 flex-[1_1_300px]">
          <h2 className="sf-h m-0">Hungry yet?</h2>
          {pickup && minutes !== undefined && (
            <p className="mt-2.5 mb-0 max-w-[28em]">
              Pickup is usually ready in about {minutes} minutes.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {pickup && (
            <a
              className="sf-btn bg-on-brand text-brand"
              href={`${pages.menu}?order=pickup`}
            >
              Order pickup
            </a>
          )}
          {delivery && (
            <a
              className={`sf-btn ${pickup ? "sf-btn-o" : "bg-on-brand text-brand"}`}
              href={`${pages.menu}?order=delivery`}
            >
              Order delivery
            </a>
          )}
          {!pickup && !delivery && (
            <a className="sf-btn bg-on-brand text-brand" href={pages.menu}>
              View the menu
            </a>
          )}
        </div>
      </div>
      <div className="mt-9 flex flex-wrap gap-x-14 gap-y-7">
        <div className="grid flex-[1_1_240px] content-start gap-2.5">
          <Logo site={site} />
          <Contact site={site} />
        </div>
        <Columns site={site} contact={false} />
      </div>
      <Bottom site={site} className="mt-8 border-line border-t pt-5" />
    </footer>
  );
}

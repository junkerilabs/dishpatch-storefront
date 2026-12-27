import { ArrowLeft, Lock } from "lucide-react";
import Link from "next/link";
import { poweredBy } from "@/lib/platform";
import { Logo } from "@/storefront/sections/headers";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { botCheckKey } from "@/storefront/site/bot-check";
import type { Dish } from "@/storefront/site/dishes";
import { phoneLabel } from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";
import { Checkout } from "./checkout";

const https = (url: string | undefined) =>
  url && /^https:\/\/[^\s/?#]/.test(url) ? url : undefined;

/** Back to the menu, the restaurant's name, and nothing else to leave by. */
function CheckoutHeader({ site }: { site: Site }) {
  return (
    <header className="sf-wrap grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-line border-b py-4">
      <Link
        href={pages.menu}
        className="inline-flex min-h-11 items-center gap-2.5 justify-self-start font-bold text-[15px] text-ink no-underline"
      >
        <ArrowLeft size={18} aria-hidden="true" />
        <span className="sr-only @min-[560px]:not-sr-only">Back to menu</span>
      </Link>
      <Logo site={site} className="text-center" />
      <p className="m-0 inline-flex items-center gap-2 justify-self-end font-bold text-[15px] text-quiet">
        <Lock size={16} aria-hidden="true" />
        <span>
          Secure{" "}
          <span className="sr-only @min-[560px]:not-sr-only">checkout</span>
        </span>
      </p>
    </header>
  );
}

/** The legal line and the number to call, and no other links. */
function CheckoutFooter({ site }: { site: Site }) {
  const privacy = https(site.restaurant.legal?.privacyUrl);
  const terms = https(site.restaurant.legal?.termsUrl);
  const phone = site.details?.phone ?? site.location?.phone;
  return (
    <footer className="sf-wrap flex flex-wrap justify-between gap-x-8 gap-y-2 border-line border-t py-7 text-[14px]">
      <p className="m-0 text-quiet">
        © {site.name}
        {privacy && (
          <>
            {" · "}
            <a href={privacy}>Privacy</a>
          </>
        )}
        {terms && (
          <>
            {" · "}
            <a href={terms}>Terms</a>
          </>
        )}
        {" · "}
        {poweredBy}
      </p>
      {phone && (
        <p className="m-0">
          Need help? Call{" "}
          <a href={`tel:${phone}`} className="font-bold">
            {phoneLabel(phone)}
          </a>
        </p>
      )}
    </footer>
  );
}

export function CheckoutPage({ site, dishes }: { site: Site; dishes: Dish[] }) {
  const { restaurant } = site;
  return (
    <SiteShell
      site={site}
      own={{
        header: <CheckoutHeader site={site} />,
        footer: <CheckoutFooter site={site} />,
      }}
    >
      <Checkout
        dishes={dishes}
        location={site.details}
        restaurant={site.name}
        manyLocations={site.locations.length > 1}
        legal={{
          termsUrl: https(restaurant.legal?.termsUrl),
          privacyUrl: https(restaurant.legal?.privacyUrl),
        }}
        mapsKey={restaurant.publicKeys?.mapsBrowserKey}
        turnstileSiteKey={botCheckKey(restaurant)}
      />
    </SiteShell>
  );
}

import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import type { Dish } from "@/storefront/site/dishes";
import { Checkout } from "./checkout";

const https = (url: string | undefined) =>
  url && /^https:\/\/[^\s/?#]/.test(url) ? url : undefined;

export function CheckoutPage({ site, dishes }: { site: Site; dishes: Dish[] }) {
  const { restaurant } = site;
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-7 pb-16">
        <h1 className="sf-h mt-0 mb-6 text-(length:--sf-h2)">Checkout</h1>
        <Checkout
          dishes={dishes}
          location={site.details}
          legal={{
            termsUrl: https(restaurant.legal?.termsUrl),
            privacyUrl: https(restaurant.legal?.privacyUrl),
          }}
          turnstileSiteKey={
            restaurant.features?.botProtection
              ? restaurant.publicKeys?.turnstile
              : undefined
          }
        />
      </div>
    </SiteShell>
  );
}

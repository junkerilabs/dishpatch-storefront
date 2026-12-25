import { Suspense } from "react";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { Auth } from "./auth";

const https = (url: string | undefined) =>
  url && /^https:\/\/[^\s/?#]/.test(url) ? url : undefined;

export function AuthPage({ site }: { site: Site }) {
  const { restaurant } = site;
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-7 pb-16">
        <Suspense fallback={null}>
          <Auth
            restaurant={restaurant.name ?? "our restaurant"}
            rewards={site.config.content.sections.some(
              (section) => section.type === "REWARDS" && section.enabled,
            )}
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
        </Suspense>
      </div>
    </SiteShell>
  );
}

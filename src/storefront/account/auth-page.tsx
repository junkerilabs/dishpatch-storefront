import { Suspense } from "react";
import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { botCheckKey } from "@/storefront/site/bot-check";
import { Register, SignIn } from "./auth";

const https = (url: string | undefined) =>
  url && /^https:\/\/[^\s/?#]/.test(url) ? url : undefined;

/** Signing in and creating an account are two pages, each with its own form. */
export function AuthPage({
  site,
  page,
}: {
  site: Site;
  page: "signIn" | "register";
}) {
  const { restaurant } = site;
  const turnstileSiteKey = botCheckKey(restaurant);
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-10 pb-20">
        <Suspense fallback={null}>
          {page === "signIn" ? (
            <SignIn turnstileSiteKey={turnstileSiteKey} />
          ) : (
            <Register
              legal={{
                termsUrl: https(restaurant.legal?.termsUrl),
                privacyUrl: https(restaurant.legal?.privacyUrl),
              }}
              turnstileSiteKey={turnstileSiteKey}
            />
          )}
        </Suspense>
      </div>
    </SiteShell>
  );
}

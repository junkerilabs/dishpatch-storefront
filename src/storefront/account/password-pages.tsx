import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { ChooseNewPassword, ForgotPassword } from "./password";

export function PasswordPage({
  site,
  step,
}: {
  site: Site;
  step: "forgot" | "reset";
}) {
  const { restaurant } = site;
  return (
    <SiteShell site={site}>
      <div className="sf-wrap pt-10 pb-20">
        {step === "forgot" ? (
          <ForgotPassword
            turnstileSiteKey={
              restaurant.features?.botProtection
                ? restaurant.publicKeys?.turnstile
                : undefined
            }
          />
        ) : (
          <ChooseNewPassword />
        )}
      </div>
    </SiteShell>
  );
}

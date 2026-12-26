import { SiteShell } from "@/storefront/sections/render";
import type { Site } from "@/storefront/sections/types";
import { botCheckKey } from "@/storefront/site/bot-check";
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
          <ForgotPassword turnstileSiteKey={botCheckKey(restaurant)} />
        ) : (
          <ChooseNewPassword />
        )}
      </div>
    </SiteShell>
  );
}

import type { SiteLook } from "@/lib/system-page";
import type { Site } from "@/storefront/sections/types";
import { themeCss, themeVariables } from "@/storefront/theme/css";
import { themeFontsHref } from "@/storefront/theme/fonts";
import { phoneLabel } from "./location-lines";

/** What a themed system page needs of this restaurant: see system-page.ts. */
export function lookOf(site: Site): SiteLook {
  const { variables } = themeVariables(
    site.theme,
    site.restaurant.branding?.brandColor,
  );
  const phone = site.details?.phone ?? site.location?.phone;
  return {
    name: site.name,
    css: themeCss(variables),
    fontsHref: themeFontsHref(site.config.look.theme),
    ...(phone ? { phone, phoneLabel: phoneLabel(phone) } : {}),
  };
}

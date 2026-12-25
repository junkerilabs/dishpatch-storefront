import type { ReactNode } from "react";
import { Providers } from "@/lib/providers";
import { ThemeHead } from "@/storefront/theme/theme-head";
import type { SiteConfig } from "./config";
import { getRestaurant } from "./restaurant";

/**
 * Everything a guest page stands in: the restaurant's theme and brand colour,
 * and the page frame the theme's sizes are measured against.
 */
export async function SiteFrame({
  config,
  children,
}: {
  config: SiteConfig;
  children: ReactNode;
}) {
  // A page can still show without the brand colour.
  const restaurant = await getRestaurant().catch(() => undefined);
  return (
    <>
      <ThemeHead
        name={config.look.theme}
        brandColour={restaurant?.branding?.brandColor}
      />
      <Providers>
        <div className="sf" data-theme={config.look.theme}>
          {children}
        </div>
      </Providers>
    </>
  );
}

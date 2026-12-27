import type { Metadata } from "next";
import { Suspense } from "react";
import { Website } from "@/admin/website/website";
import { getSiteConfig } from "@/storefront/site/get-site-config";
import { defaultThemeName, loadTheme } from "@/storefront/theme";

export const metadata: Metadata = { title: "Website" };

export default function WebsitePage() {
  return (
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  );
}

async function Screen() {
  // The site's own colours, so a brand colour is shown as the site will show
  // it. Without the design, the usual one's colours stand in.
  const name = await getSiteConfig().then(
    (config) => config.look.theme,
    () => defaultThemeName,
  );
  const theme = await loadTheme(name);
  return (
    <Website
      palette={theme[theme.mode]}
      uploadOrigin={process.env.MEDIA_UPLOAD_ORIGIN ?? ""}
    />
  );
}

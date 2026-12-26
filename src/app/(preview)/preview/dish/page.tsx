import { Suspense } from "react";
import { DishPreview } from "@/storefront/menu/dish-preview";
import { getSiteConfig } from "@/storefront/site/get-site-config";
import { SiteFrame } from "@/storefront/site/site-frame";

/**
 * An empty page in the site's live theme that draws one dish card. The
 * admin's item editor shows it in a frame, so the theme's code stays out of
 * the admin. It holds nothing of the restaurant's until the editor, on the
 * same site, sends it a dish.
 */
export default function DishPreviewPage() {
  return (
    <Suspense fallback={null}>
      <Themed />
    </Suspense>
  );
}

async function Themed() {
  return (
    <SiteFrame config={await getSiteConfig()}>
      <DishPreview />
    </SiteFrame>
  );
}

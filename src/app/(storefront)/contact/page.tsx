import type { Metadata } from "next";
import { Suspense } from "react";
import { getLocation } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import type { Location } from "@/api/generated/model";
import { ContactPage } from "@/storefront/contact/contact-page";
import { getSite } from "@/storefront/site/get-site";

export const metadata: Metadata = { title: "Contact" };

/** The most locations whose hours the page reads. */
const mostHours = 12;

export default function Contact() {
  return (
    <Suspense fallback={null}>
      <LiveContact />
    </Suspense>
  );
}

async function LiveContact() {
  const site = await getSite();
  const details = new Map<string, Location>();
  if (site.location?.id && site.details)
    details.set(site.location.id, site.details);
  await Promise.all(
    site.locations.slice(0, mostHours).map(async ({ id }) => {
      if (!id || details.has(id)) return;
      // A card without hours is better than no page.
      const found = await getLocation(id).then(
        (response) => response.data,
        () => undefined,
      );
      if (found) details.set(id, found);
    }),
  );
  return <ContactPage site={site} details={details} />;
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { EmailLinkPage } from "@/storefront/account/email-link-page";
import { getSite } from "@/storefront/site/get-site";

export const metadata: Metadata = {
  title: "Confirm your new email",
  robots: { index: false },
  // The link's address holds a token: keep it out of the Referer header.
  referrer: "no-referrer",
};

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Live />
    </Suspense>
  );
}

async function Live() {
  return <EmailLinkPage site={await getSite()} kind="change" />;
}

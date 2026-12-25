import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountPage } from "@/storefront/account/account-page";
import { getSite } from "@/storefront/site/get-site";

export const metadata: Metadata = {
  title: "Your account",
  robots: { index: false },
};

export default function Account() {
  return (
    <Suspense fallback={null}>
      <LiveAccount />
    </Suspense>
  );
}

async function LiveAccount() {
  return <AccountPage site={await getSite()} />;
}

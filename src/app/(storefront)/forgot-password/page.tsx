import type { Metadata } from "next";
import { Suspense } from "react";
import { PasswordPage } from "@/storefront/account/password-pages";
import { getSite } from "@/storefront/site/get-site";

export const metadata: Metadata = {
  title: "Forgot your password?",
  robots: { index: false },
  // The reset link's address holds a token: keep it out of the Referer header.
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
  return <PasswordPage site={await getSite()} step="forgot" />;
}

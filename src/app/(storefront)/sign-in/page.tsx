import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPage } from "@/storefront/account/auth-page";
import { getSite } from "@/storefront/site/get-site";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false },
};

export default function SignIn() {
  return (
    <Suspense fallback={null}>
      <LiveSignIn />
    </Suspense>
  );
}

async function LiveSignIn() {
  return <AuthPage site={await getSite()} page="signIn" />;
}

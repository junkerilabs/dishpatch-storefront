import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPage } from "@/storefront/account/auth-page";
import { getSite } from "@/storefront/site/get-site";

export const metadata: Metadata = {
  title: "Create an account",
  robots: { index: false },
};

export default function Register() {
  return (
    <Suspense fallback={null}>
      <LiveRegister />
    </Suspense>
  );
}

async function LiveRegister() {
  return <AuthPage site={await getSite()} page="register" />;
}

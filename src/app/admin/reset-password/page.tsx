import type { Metadata } from "next";
import { Suspense } from "react";
import { getAdminSite } from "@/admin/get-restaurant";
import { ResetPassword } from "@/admin/reset-password";
import { SignInFrame } from "@/admin/sign-in-frame";

export const metadata: Metadata = {
  title: "Choose a new password",
  // The address holds the token: keep it out of the Referer header.
  referrer: "no-referrer",
};

export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  return (
    <Suspense fallback={null}>
      <Screen searchParams={searchParams} />
    </Suspense>
  );
}

async function Screen({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const site = await getAdminSite();
  return (
    <SignInFrame restaurant={site.restaurant}>
      <ResetPassword token={typeof token === "string" ? token : undefined} />
    </SignInFrame>
  );
}

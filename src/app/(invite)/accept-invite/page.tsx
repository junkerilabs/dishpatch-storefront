import { Suspense } from "react";
import { getAdminSite } from "@/admin/get-restaurant";
import { ResetPassword } from "@/admin/reset-password";
import { SignInFrame } from "@/admin/sign-in-frame";

type Asked = Promise<{ token?: string | string[] }>;

export default function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Asked;
}) {
  return (
    <Suspense fallback={null}>
      <Screen searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * An invited person chooses their password here and goes on to the admin.
 * The backend takes an invitation's token where it takes a reset link's.
 */
async function Screen({ searchParams }: { searchParams: Asked }) {
  const { token } = await searchParams;
  const site = await getAdminSite();
  return (
    <SignInFrame restaurant={site.restaurant}>
      <ResetPassword
        purpose="invite"
        restaurant={site.restaurant}
        token={typeof token === "string" ? token : undefined}
      />
    </SignInFrame>
  );
}

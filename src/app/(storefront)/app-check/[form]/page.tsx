import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppCheck } from "@/storefront/app-check/app-check";
import { isAppForm } from "@/storefront/app-check/forms";
import { botCheckKey } from "@/storefront/site/bot-check";
import { getRestaurant } from "@/storefront/site/restaurant";

export const metadata: Metadata = {
  title: "Security check",
  robots: { index: false },
};

type Props = PageProps<"/app-check/[form]">;

/** For the restaurant's app, which shows it inside a form. Nothing links to it. */
export default function AppCheckPage(props: Props) {
  return (
    <Suspense fallback={null}>
      <Check {...props} />
    </Suspense>
  );
}

async function Check({ params }: Props) {
  const { form } = await params;
  if (!isAppForm(form)) notFound();
  return (
    <AppCheck
      form={form}
      turnstileSiteKey={botCheckKey(await getRestaurant())}
    />
  );
}

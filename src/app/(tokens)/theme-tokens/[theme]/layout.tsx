import "@/storefront/storefront.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { isThemeName, themeNames } from "@/storefront/theme";
import { ThemeHead } from "@/storefront/theme/theme-head";

export const metadata: Metadata = {
  title: "Theme tokens",
  robots: { index: false },
};

export function generateStaticParams() {
  return themeNames.map((name) => ({ theme: name.toLowerCase() }));
}

/**
 * A reference page for the people building the site: every value a theme sets,
 * drawn with the same variables and classes the real pages use. proxy.ts only
 * lets it through when THEME_TOKENS_PAGE is set.
 */
export default async function TokensLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ theme: string }>;
}) {
  const name = (await params).theme.toUpperCase();
  if (!isThemeName(name)) notFound();
  return (
    <html lang="en">
      <head>
        <ThemeHead name={name} />
      </head>
      <body>
        <div className="sf">{children}</div>
      </body>
    </html>
  );
}

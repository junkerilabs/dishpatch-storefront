import "@fontsource-variable/red-hat-display/wght.css";
import "@fontsource-variable/red-hat-text/wght.css";
import "../globals.css";
import "@/api/server";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/lib/providers";

export const metadata: Metadata = { title: "Order online" };

export default function StorefrontLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

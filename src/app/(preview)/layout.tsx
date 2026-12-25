import "@/storefront/storefront.css";
import "@/api/server";
import type { Metadata } from "next";
import type { ReactNode } from "react";

// A preview is private: search engines are told to stay away, here and in the
// response headers that next.config.ts sets for /preview.
export const metadata: Metadata = {
  title: "Preview",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PreviewLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

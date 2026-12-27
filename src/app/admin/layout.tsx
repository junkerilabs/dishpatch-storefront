import "@fontsource-variable/red-hat-display/wght.css";
import "@fontsource-variable/red-hat-text/wght.css";
import "@/admin/admin.css";
import "@/api/server";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/lib/providers";

export const metadata: Metadata = {
  title: "Restaurant admin",
  // Staff pages are never for search engines.
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

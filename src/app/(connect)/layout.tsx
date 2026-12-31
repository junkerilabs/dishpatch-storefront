import "@fontsource-variable/red-hat-display/wght.css";
import "@fontsource-variable/red-hat-text/wght.css";
import "@/admin/admin.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/lib/providers";

// A page of the platform's, not of one restaurant: it has the admin's look.
export const metadata: Metadata = {
  title: "Connect a chat agent",
  robots: { index: false, follow: false },
};

export default function ConnectLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

import "@fontsource-variable/red-hat-display/wght.css";
import "@fontsource-variable/red-hat-text/wght.css";
import "@/admin/admin.css";
import "@/api/server";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/lib/providers";

// The page a staff invitation opens. It leads into the admin, so it has the
// admin's look, not the restaurant's theme. The backend's INVITATION_URL
// puts it at /accept-invite, outside /admin.
export const metadata: Metadata = {
  title: "Staff invitation",
  robots: { index: false, follow: false },
  // The address holds the token: keep it out of the Referer header.
  referrer: "no-referrer",
};

export default function InviteLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

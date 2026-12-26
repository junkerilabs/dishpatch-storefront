"use client";

import { useEffect } from "react";
import { useListLocations } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import { phoneLabel } from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";

/**
 * A page that failed while it was being drawn. It stands inside the
 * restaurant's theme. The reference is Next.js's own id for the failure,
 * which the server's log carries beside the error and the backend's request id.
 */
export default function StorefrontError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  // The phone number, if the backend still answers that much.
  const locations = useListLocations(undefined, {
    query: { retry: false, staleTime: 60_000 },
  });
  const phone = locations.data?.data.content?.find((one) => one.phone)?.phone;
  return (
    <main id="main" className="sf-wrap grid min-h-[70svh] content-center">
      <section className="grid max-w-[36rem] justify-items-start gap-4 rounded-panel border border-line bg-card p-[clamp(24px,4cqi,40px)]">
        <h1 className="sf-h m-0 text-(length:--sf-h2)">Something went wrong</h1>
        <p className="m-0 text-quiet">
          This is a problem on our side, not with anything you did. Please try
          again in a moment.
        </p>
        <div className="mt-2 flex flex-wrap gap-3">
          <button type="button" className="sf-btn sf-btn-p" onClick={reset}>
            Try again
          </button>
          <a className="sf-btn sf-btn-o" href={pages.menu}>
            Back to the menu
          </a>
          {phone && (
            <a className="sf-btn sf-btn-o" href={`tel:${phone}`}>
              Call {phoneLabel(phone)}
            </a>
          )}
        </div>
        {error.digest && (
          <p className="m-0 text-[14px] text-quiet">
            If you call us about this, give this reference:{" "}
            <code className="font-bold text-ink [overflow-wrap:anywhere]">
              {error.digest}
            </code>
          </p>
        )}
      </section>
    </main>
  );
}

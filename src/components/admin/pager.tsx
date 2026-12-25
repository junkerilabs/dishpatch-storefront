import Link from "next/link";
import type { PageMetadata } from "@/api/generated/model";
import { linkClass } from "./button";

/**
 * "Showing 1–50 of 230" with Previous and Next, from the server's own page
 * figures. The links are real addresses, so a page can be shared.
 */
export function Pager({
  page,
  shown,
  noun,
  href,
}: {
  page: PageMetadata | undefined;
  /** Rows on this page. */
  shown: number;
  /** "restaurants" */
  noun: string;
  /** The address of a page, numbered from 1. */
  href: (page: number) => string;
}) {
  if (!page) return null;
  const number = page.number ?? 0;
  const size = page.size ?? shown;
  const total = page.totalElements ?? shown;
  const pages = page.totalPages ?? 1;
  const first = shown === 0 ? 0 : number * size + 1;
  const last = number * size + shown;
  return (
    <nav
      aria-label={`Pages of ${noun}`}
      className="border-line flex items-center justify-between gap-3 border-t px-4 py-1.5"
    >
      <span className="text-mut text-sm">
        {total === 0
          ? `No ${noun}`
          : `Showing ${first.toLocaleString("en-US")}–${last.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`}
      </span>
      <span className="flex gap-4">
        {number > 0 ? (
          <Link href={href(number)} className={linkClass}>
            Previous
          </Link>
        ) : null}
        {number + 1 < pages ? (
          <Link href={href(number + 2)} className={linkClass}>
            Next
          </Link>
        ) : null}
      </span>
    </nav>
  );
}

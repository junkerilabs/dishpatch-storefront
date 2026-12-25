"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ListParams, listHref, parseListParams } from "./list-params";

type Options = Parameters<typeof parseListParams>[1];

/**
 * The list state from the address, and ways to change it. The shell's chosen
 * location is in the same address and is carried through every change.
 */
export function useListParams(given: Options = {}) {
  const options = {
    ...given,
    filters: [...(given.filters ?? []), "location"],
  };
  const router = useRouter();
  const pathname = usePathname();
  const params = parseListParams(useSearchParams(), options);

  const href = (patch: Partial<ListParams>) =>
    listHref(
      pathname,
      {
        ...params,
        ...patch,
        // Any change but a page change starts again from the first page.
        page: patch.page ?? 1,
        filters: { ...params.filters, ...patch.filters },
      },
      options,
    );

  return {
    params,
    href,
    /** A filter, sort or page change: a new history entry, so Back undoes it. */
    go: (patch: Partial<ListParams>) => router.push(href(patch)),
    /** Typing in the search box: replaces the entry, one Back leaves the search. */
    replace: (patch: Partial<ListParams>) =>
      router.replace(href(patch), { scroll: false }),
  };
}

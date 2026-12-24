import type { PageMetadata } from "@/api/generated/model";

/** Lists paged by number: `?page=0&size=50`, answered with `{content, page}`. */
export function nextPage(page: PageMetadata | undefined) {
  if (!page) return undefined;
  return page.number + 1 < page.totalPages ? page.number + 1 : undefined;
}

/**
 * Lists that only grow (orders, loyalty history) are paged by cursor. The
 * response's `nextCursor` or `next` goes back as `?cursor=`; none means the end.
 */
export function nextCursor(
  response: { nextCursor?: string; next?: string } | undefined,
) {
  return response?.nextCursor || response?.next || undefined;
}

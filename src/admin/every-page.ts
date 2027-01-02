import {
  getListOrdersQueryKey,
  listOrders,
} from "@/api/generated/endpoints/order-controller/order-controller";
import {
  listLocations,
  useListLocations,
} from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import {
  listUsers,
  useListUsers,
} from "@/api/generated/endpoints/user-management-controller/user-management-controller";
import type {
  ListOrdersParams,
  ListUsersParams,
  PageMetadata,
} from "@/api/generated/model";

// The backend gives a list in pages of at most 100. Where a screen needs the
// whole list, such as the open orders, a list cut off after one page would
// leave people and orders out without a word.

/** The most the backend puts on one page. */
export const fullPage = 100;
/** So that no list, however long, keeps a browser asking without end. */
export const mostPages = 10;

/** Every row of a list that is read by page number, as one page. */
export async function everyRow<
  T extends { data: { content?: unknown[]; page?: PageMetadata } },
>(read: (page: number) => Promise<T>): Promise<T> {
  const first = await read(0);
  const pages = Math.min(first.data.page?.totalPages ?? 1, mostPages);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
      read(index + 1),
    ),
  );
  if (rest.length === 0) return first;
  const content = [first, ...rest].flatMap(({ data }) => data.content ?? []);
  return { ...first, data: { ...first.data, content } };
}

/**
 * Every order that fits, for `useListOrders`. `nextCursor` stays in the
 * answer only where there are more orders than were read.
 */
export const everyOrder = (query: Omit<ListOrdersParams, "cursor">) => ({
  queryKey: getListOrdersQueryKey(query),
  queryFn: async ({ signal }: { signal?: AbortSignal }) => {
    const first = await listOrders(query, { signal });
    const orders = [...(first.data.orders ?? [])];
    let cursor = first.data.nextCursor;
    for (let page = 1; cursor && page < mostPages; page++) {
      const { data } = await listOrders({ ...query, cursor }, { signal });
      orders.push(...(data.orders ?? []));
      cursor = data.nextCursor;
    }
    // An order that moved between two pages is on both.
    const once = [...new Map(orders.map((one) => [one.id, one])).values()];
    return {
      ...first,
      data: { ...first.data, orders: once, nextCursor: cursor },
    };
  },
});

/** Every location of the restaurant, as its website lists them. */
export const useEveryLocation = (enabled = true) =>
  useListLocations(
    { size: fullPage },
    {
      query: {
        enabled,
        queryFn: ({ signal }) =>
          everyRow((page) =>
            listLocations({ size: fullPage, page }, { signal }),
          ),
      },
    },
  );

/** Everyone with an account here that the filter takes. */
export const useEveryUser = (
  filter: Omit<ListUsersParams, "page" | "size"> = {},
) =>
  useListUsers(
    { ...filter, size: fullPage },
    {
      query: {
        queryFn: ({ signal }) =>
          everyRow((page) =>
            listUsers({ ...filter, size: fullPage, page }, { signal }),
          ),
      },
    },
  );

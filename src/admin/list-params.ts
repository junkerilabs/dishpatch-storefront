/**
 * A list's search, filters, page and sort live in the web address, so a
 * filtered list can be shared as a link and Back returns to it.
 */
export type ListParams = {
  q: string;
  page: number;
  /** "name,asc": a property and a direction, as the API takes it. */
  sort: string;
  /** Any other filter, by its name in the address. */
  filters: Record<string, string>;
};

type Options = {
  /** Filters this list has. Anything else in the address is ignored. */
  filters?: readonly string[];
  /** Properties the server can sort by. */
  sortable?: readonly string[];
  defaultSort?: string;
};

type Query = { get(name: string): string | null };

export function parseListParams(
  query: Query,
  options: Options = {},
): ListParams {
  const page = Number(query.get("page") ?? "1");
  const sort = query.get("sort") ?? "";
  const [property, direction] = sort.split(",");
  const sortOk =
    (options.sortable ?? []).includes(property) &&
    (direction === "asc" || direction === "desc");
  const filters: Record<string, string> = {};
  for (const name of options.filters ?? []) {
    const value = query.get(name);
    if (value) filters[name] = value;
  }
  return {
    q: (query.get("q") ?? "").slice(0, 200),
    // Pages are numbered from 1 in the address and from 0 in the API.
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    sort: sortOk ? sort : (options.defaultSort ?? ""),
    filters,
  };
}

/** The address for a list state. Defaults are left out, so links stay short. */
export function listHref(
  pathname: string,
  params: ListParams,
  options: Options = {},
) {
  const query = new URLSearchParams();
  if (params.q) query.set("q", params.q);
  for (const [name, value] of Object.entries(params.filters))
    if (value) query.set(name, value);
  if (params.sort && params.sort !== (options.defaultSort ?? ""))
    query.set("sort", params.sort);
  if (params.page > 1) query.set("page", String(params.page));
  const text = query.toString();
  return text ? `${pathname}?${text}` : pathname;
}

/** The next sort when a column header is pressed: ascending, then descending. */
export function toggleSort(current: string, property: string) {
  return current === `${property},asc` ? `${property},desc` : `${property},asc`;
}

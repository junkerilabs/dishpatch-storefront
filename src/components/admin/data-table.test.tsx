import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listHref, parseListParams, toggleSort } from "@/admin/list-params";
import { ApiProblem } from "@/api/http";
import { LinkButton } from "./button";
import { Chip } from "./chip";
import { type Column, DataTable } from "./data-table";
import { Check } from "./field";
import { Pager } from "./pager";

type Row = { id: string; name: string; orders: number };
const columns: Column<Row>[] = [
  { id: "name", header: "Dish", sortable: true, cell: (row) => row.name },
  { id: "orders", header: "Orders", numeric: true, cell: (row) => row.orders },
  { id: "actions", header: "Actions", hiddenHeader: true, cell: () => "Edit" },
];
const rows: Row[] = [
  { id: "1", name: "First example", orders: 12 },
  { id: "2", name: "Second example", orders: 7 },
];
const base = {
  label: "Dishes",
  columns,
  rowKey: (row: Row) => row.id,
  empty: "No dish matches.",
};
const refusal = new ApiProblem(
  { code: "X", requestId: "req-42" },
  new Response(null, { status: 500 }),
);

describe("the shared table", () => {
  it("shows the page the server returned", () => {
    render(<DataTable {...base} rows={rows} />);
    const table = screen.getByRole("table", { name: "Dishes" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(
      within(table).getByRole("cell", { name: "Second example" }),
    ).toBeVisible();
    expect(
      within(table).getByRole("columnheader", { name: "Actions" }),
    ).toBeInTheDocument();
  });

  it("is loading: rows of placeholders, announced once", () => {
    render(<DataTable {...base} rows={undefined} loading />);
    expect(screen.getAllByTestId("loading-row")).toHaveLength(3);
    expect(screen.getByRole("status")).toHaveTextContent("Loading dishes…");
    expect(screen.getByRole("table")).toHaveAttribute("aria-busy", "true");
  });

  it("is empty: says so in the screen's own words", () => {
    render(<DataTable {...base} rows={[]} />);
    expect(screen.getByRole("status")).toHaveTextContent("No dish matches.");
  });

  it("failed: says what happened, shows the request ID and offers another try", async () => {
    const onRetry = vi.fn();
    render(
      <DataTable
        {...base}
        rows={undefined}
        error={refusal}
        onRetry={onRetry}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Dishes could not be loaded");
    expect(alert).toHaveTextContent("Request ID: req-42");
    expect(screen.queryByRole("table")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("keeps the rows it has when a refresh fails", () => {
    render(<DataTable {...base} rows={rows} error={refusal} />);
    expect(screen.getByRole("cell", { name: "Second example" })).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This list could not be refreshed",
    );
  });

  it("reports the header pressed and shows the server's sort", async () => {
    const onSort = vi.fn();
    render(
      <DataTable {...base} rows={rows} sort="name,desc" onSort={onSort} />,
    );
    const header = screen.getByRole("columnheader", { name: "Dish" });
    expect(header).toHaveAttribute("aria-sort", "descending");
    await userEvent.click(within(header).getByRole("button"));
    expect(onSort).toHaveBeenCalledWith("name");
    // The table does not reorder: the server does.
    expect(screen.getAllByRole("row")[1]).toHaveTextContent("First example");
    expect(
      within(screen.getByRole("columnheader", { name: "Orders" })).queryByRole(
        "button",
      ),
    ).toBeNull();
  });
});

describe("the pager", () => {
  const href = (page: number) => `/admin/menu?page=${page}`;

  it("counts from the server's totals and links both ways", () => {
    render(
      <Pager
        page={{ number: 1, size: 50, totalElements: 230, totalPages: 5 }}
        shown={50}
        noun="dishes"
        href={href}
      />,
    );
    expect(screen.getByText("Showing 51–100 of 230")).toBeVisible();
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/admin/menu?page=1",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/admin/menu?page=3",
    );
  });

  it("offers no link past either end, and says when there is nothing", () => {
    const { rerender } = render(
      <Pager
        page={{ number: 0, size: 50, totalElements: 3, totalPages: 1 }}
        shown={3}
        noun="dishes"
        href={href}
      />,
    );
    expect(screen.getByText("Showing 1–3 of 3")).toBeVisible();
    expect(screen.queryByRole("link")).toBeNull();
    rerender(
      <Pager
        page={{ number: 0, size: 50, totalElements: 0, totalPages: 0 }}
        shown={0}
        noun="dishes"
        href={href}
      />,
    );
    expect(screen.getByText("No dishes")).toBeVisible();
  });
});

describe("a table too wide for its card", () => {
  const sizes = (scroll: number, client: number) => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(
      scroll,
    );
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
      client,
    );
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const show = () =>
    render(
      <DataTable
        label="Orders"
        columns={[{ id: "name", header: "Name", cell: (row) => row.name }]}
        rows={[{ name: "First" }]}
        rowKey={(row) => row.name}
        empty="None"
      />,
    );

  it("can be scrolled from the keyboard: the box is a named tab stop", async () => {
    sizes(900, 500);
    show();
    const box = await screen.findByRole("group", {
      name: "Orders: scrolls sideways",
    });
    expect(box).toHaveAttribute("tabindex", "0");
    expect(box).toContainElement(screen.getByRole("table", { name: "Orders" }));
  });

  it("adds no tab stop when the table fits", () => {
    sizes(500, 500);
    show();
    expect(screen.queryByRole("group")).toBeNull();
    expect(
      screen.getByRole("table", { name: "Orders" }).parentElement,
    ).not.toHaveAttribute("tabindex");
  });
});

describe("on a phone", () => {
  it("each row is a stacked card: a title, then every value under its column's name", () => {
    render(<DataTable {...base} rows={rows} />);
    const table = screen.getByRole("table", { name: "Dishes" });
    expect(table).toHaveClass("dp-stacked");
    const cells = within(screen.getAllByRole("row")[1]).getAllByRole("cell");
    expect(cells[0]).toHaveAttribute("data-title");
    expect(cells[0]).not.toHaveAttribute("data-label");
    expect(cells[1]).toHaveAttribute("data-label", "Orders");
    // An actions column has no visible name on a wide screen or a narrow one.
    expect(cells[2]).not.toHaveAttribute("data-label");
    // The header row is still there for screen readers.
    expect(screen.getAllByRole("columnheader")).toHaveLength(3);
  });

  it("can stay a table that scrolls sideways instead", () => {
    render(<DataTable {...base} rows={rows} stacked={false} />);
    expect(screen.getByRole("table")).not.toHaveClass("dp-stacked");
  });
});

type Dish = { id: string; name: string; archived: boolean };

function Dishes() {
  const [dishes, setDishes] = useState<Dish[]>([
    { id: "1", name: "First example", archived: false },
    { id: "2", name: "Second example", archived: true },
  ]);
  const [archived, setArchived] = useState(false);
  const set = (id: string, to: boolean) =>
    setDishes((all) =>
      all.map((dish) => (dish.id === id ? { ...dish, archived: to } : dish)),
    );
  return (
    <>
      <Check
        label="Show archived"
        checked={archived}
        onChange={(event) => setArchived(event.target.checked)}
      />
      <DataTable<Dish>
        label="Dishes"
        rowKey={(dish) => dish.id}
        empty="No dishes."
        rows={dishes.filter((dish) => archived || !dish.archived)}
        columns={[
          {
            id: "name",
            header: "Dish",
            cell: (dish) => (
              <>
                {dish.name} {dish.archived ? <Chip>Archived</Chip> : null}
              </>
            ),
          },
          {
            id: "actions",
            header: "Actions",
            hiddenHeader: true,
            cell: (dish) =>
              dish.archived ? (
                <LinkButton onClick={() => set(dish.id, false)}>
                  Bring back<span className="sr-only"> {dish.name}</span>
                </LinkButton>
              ) : (
                <LinkButton onClick={() => set(dish.id, true)}>
                  Archive<span className="sr-only"> {dish.name}</span>
                </LinkButton>
              ),
          },
        ]}
      />
    </>
  );
}

describe("an archived record", () => {
  it("is brought back from the same table it was archived in", async () => {
    const user = userEvent.setup();
    render(<Dishes />);
    expect(screen.queryByRole("row", { name: /Second example/ })).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "Show archived" }));
    const row = screen.getByRole("row", { name: /Second example/ });
    expect(within(row).getByText("Archived")).toBeVisible();
    await user.click(within(row).getByRole("button", { name: /Bring back/ }));
    expect(within(row).queryByText("Archived")).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "Show archived" }));
    expect(screen.getByRole("row", { name: /Second example/ })).toBeVisible();
  });
});

describe("a list's state in the address", () => {
  const options = {
    filters: ["status", "location"],
    sortable: ["name", "price"],
    defaultSort: "name,asc",
  };
  const read = (query: string) =>
    parseListParams(new URLSearchParams(query), options);

  it("is read with care: unknown filters and sorts are ignored", () => {
    expect(read("q=momo&status=ARCHIVED&page=3&sort=price,desc&x=1")).toEqual({
      q: "momo",
      page: 3,
      sort: "price,desc",
      filters: { status: "ARCHIVED" },
    });
    expect(read("page=0&sort=secret,asc").page).toBe(1);
    expect(read("sort=secret,asc").sort).toBe("name,asc");
  });

  it("is written short, and keeps the shell's location", () => {
    expect(
      listHref(
        "/admin/menu",
        { q: "", page: 1, sort: "name,asc", filters: { location: "loc-1" } },
        options,
      ),
    ).toBe("/admin/menu?location=loc-1");
    expect(
      listHref(
        "/admin/menu",
        { q: "momo", page: 2, sort: "price,desc", filters: {} },
        options,
      ),
    ).toBe("/admin/menu?q=momo&sort=price%2Cdesc&page=2");
  });

  it("sorts ascending first, then descending", () => {
    expect(toggleSort("", "name")).toBe("name,asc");
    expect(toggleSort("name,asc", "name")).toBe("name,desc");
    expect(toggleSort("name,desc", "name")).toBe("name,asc");
  });
});

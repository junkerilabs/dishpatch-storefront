"use client";

import {
  createColumnHelper,
  type RowData,
  rowSortingFeature,
  type SortingState,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { cn } from "cn";
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ProblemNotice } from "./problem-notice";

export type Column<T extends RowData> = {
  /** The property the server sorts by, and the column's key. */
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** The server can sort by this column. */
  sortable?: boolean;
  /** Right-aligned figures. */
  numeric?: boolean;
  /** The header is for screen readers only (an actions column). */
  hiddenHeader?: boolean;
  /**
   * On a phone a row is a stacked card. The first column is its title; set
   * this on another column to make that the title instead.
   */
  title?: boolean;
};

const features = tableFeatures({ rowSortingFeature });

/**
 * A table too wide for its card scrolls sideways inside it. Only while it
 * does is the box a tab stop with a name, so the arrow keys can scroll it;
 * a table that fits adds nothing to the tab order.
 */
export function ScrollSideways({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const measure = () => setScrolls(element.scrollWidth > element.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    measure();
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={box}
      // Positioned, so a screen-reader-only label at the far end of a wide
      // table is clipped with it and does not widen the page.
      className="relative overflow-x-auto"
      {...(scrolls
        ? {
            // A group, not a landmark: a page may have several.
            role: "group",
            "aria-label": `${label}: scrolls sideways`,
            tabIndex: 0,
          }
        : {})}
    >
      {children}
    </div>
  );
}

const sortNames = { asc: "ascending", desc: "descending" } as const;

/**
 * The admin's table: one look, and one way to load, be empty and fail.
 * Sorting, paging and filtering are the server's work; this shows the page it
 * returned and reports which header was pressed.
 */
export function DataTable<T extends RowData>({
  label,
  columns,
  rows,
  rowKey,
  sort = "",
  onSort,
  loading = false,
  error,
  onRetry,
  empty,
  rowClassName,
  stacked = true,
}: {
  /** The table's accessible name. */
  label: string;
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T, index: number) => string;
  /** "name,asc" */
  sort?: string;
  onSort?: (property: string) => void;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  /** What to say when the server returned no rows. */
  empty: ReactNode;
  rowClassName?: (row: T) => string | undefined;
  /**
   * On a phone each row becomes a stacked card, with every value under its
   * column's name. False keeps the table and lets it scroll sideways.
   */
  stacked?: boolean;
}) {
  const [sortId, direction] = sort.split(",");
  const sorting: SortingState = sortId
    ? [{ id: sortId, desc: direction === "desc" }]
    : [];
  const helper = createColumnHelper<typeof features, T>();
  const table = useTable({
    features,
    data: rows ?? [],
    columns: columns.map((column) =>
      helper.display({
        id: column.id,
        header: column.header,
        enableSorting: Boolean(column.sortable && onSort),
        cell: ({ row }) => column.cell(row.original),
      }),
    ),
    getRowId: rowKey,
    // The server sorts: the table only shows which column and direction.
    manualSorting: true,
    state: { sorting },
  });
  const byId = new Map(columns.map((column) => [column.id, column]));
  const titleId = (columns.find((column) => column.title) ?? columns[0])?.id;

  if (error && !rows)
    return (
      <div className="px-4 pb-4">
        <ProblemNotice
          error={error}
          title={`${label} could not be loaded`}
          onRetry={onRetry}
        />
      </div>
    );

  return (
    <ScrollSideways label={label}>
      <table
        className={cn("dp-table", stacked && "dp-stacked")}
        aria-label={label}
        aria-busy={loading}
      >
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => {
                const column = byId.get(header.column.id);
                // A column without an accessor cannot be sorted by the table,
                // and need not be: the server sorts, so read the address's sort.
                const sorted =
                  header.column.id === sortId &&
                  (direction === "asc" || direction === "desc")
                    ? direction
                    : false;
                const canSort = Boolean(column?.sortable && onSort);
                const Icon =
                  sorted === "asc"
                    ? ArrowUpIcon
                    : sorted === "desc"
                      ? ArrowDownIcon
                      : ChevronsUpDownIcon;
                return (
                  <th
                    key={header.id}
                    scope="col"
                    className={cn(column?.numeric && "num")}
                    aria-sort={sorted ? sortNames[sorted] : undefined}
                  >
                    {canSort ? (
                      <button
                        type="button"
                        onClick={() => onSort?.(header.column.id)}
                        className="-my-2.5 inline-flex min-h-11 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 font-[inherit] tracking-[inherit] text-inherit uppercase"
                      >
                        {column?.header}
                        <Icon aria-hidden="true" className="size-3.5" />
                      </button>
                    ) : column?.hiddenHeader ? (
                      <span className="sr-only">{column.header}</span>
                    ) : (
                      column?.header
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {rows === undefined && loading
            ? ["a", "b", "c"].map((key) => (
                <tr key={key} data-testid="loading-row">
                  {columns.map((column) => (
                    <td key={column.id}>
                      <span className="bg-soft block h-4 w-3/5 animate-pulse rounded motion-reduce:animate-none" />
                    </td>
                  ))}
                </tr>
              ))
            : table.getRowModel().rows.map((row) => (
                <tr key={row.id} className={rowClassName?.(row.original)}>
                  {row.getAllCells().map((cell) => {
                    const column = byId.get(cell.column.id);
                    return (
                      <td
                        key={cell.id}
                        className={cn(column?.numeric && "num")}
                        // The column's name, shown beside the value when
                        // the row is a stacked card.
                        data-label={
                          column?.hiddenHeader || column?.id === titleId
                            ? undefined
                            : column?.header
                        }
                        data-title={column?.id === titleId ? "" : undefined}
                      >
                        {column?.cell(row.original)}
                      </td>
                    );
                  })}
                </tr>
              ))}
        </tbody>
      </table>
      {rows === undefined && loading ? (
        <p role="status" className="sr-only">
          Loading {label.toLowerCase()}…
        </p>
      ) : null}
      {rows?.length === 0 ? (
        <div role="status" className="text-mut px-4 py-8 text-center">
          {empty}
        </div>
      ) : null}
      {error && rows ? (
        <div className="px-4 pb-4">
          <ProblemNotice
            error={error}
            title="This list could not be refreshed"
            onRetry={onRetry}
          />
        </div>
      ) : null}
    </ScrollSideways>
  );
}

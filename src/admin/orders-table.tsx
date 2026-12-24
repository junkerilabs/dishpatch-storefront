"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { useState } from "react";
import {
  getListOrdersQueryKey,
  getOrder,
  useChangeOrderStatus,
  useListOrders,
} from "@/api/generated/endpoints/order-controller/order-controller";
import type { OrderSummaryResponse } from "@/api/generated/model";
import type { ApiProblem } from "@/api/http";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney } from "@/lib/money";

const statusNames: Record<string, string> = {
  PENDING: "New",
  CONFIRMED: "New",
  PREPARING: "Preparing",
};

const sortNames = {
  asc: "ascending",
  desc: "descending",
  none: undefined,
} as const;

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { text: sortFn_text },
});
const column = createColumnHelper<typeof features, OrderSummaryResponse>();
const columns = column.columns([
  column.accessor("orderNumber", { header: "Order", sortFn: "text" }),
  column.accessor("guestName", { header: "Guest", sortFn: "text" }),
  column.accessor("total", {
    header: "Total",
    enableSorting: false,
    cell: ({ row: { original } }) =>
      formatMoney({ amount: original.total, currency: original.currency }),
  }),
  column.accessor("status", {
    header: "Status",
    enableSorting: false,
    // An enum value this build does not know shows as "Other".
    cell: ({ getValue }) => (
      <Badge variant="secondary">
        {statusNames[getValue() ?? ""] ?? "Other"}
      </Badge>
    ),
  }),
]);
const noOrders: OrderSummaryResponse[] = [];

type Opened = { order: OrderSummaryResponse; etag: string };

export function OrdersTable() {
  const queryClient = useQueryClient();
  const orders = useListOrders();
  const changeStatus = useChangeOrderStatus<ApiProblem>();
  const [opened, setOpened] = useState<Opened>();
  const table = useTable({
    features,
    columns,
    data: orders.data?.data.orders ?? noOrders,
  });

  async function open(order: OrderSummaryResponse) {
    const response = await getOrder(order.id ?? "");
    setOpened({ order, etag: response.headers.get("ETag") ?? "" });
  }

  function reload() {
    setOpened(undefined);
    changeStatus.reset();
    return queryClient.invalidateQueries({ queryKey: getListOrdersQueryKey() });
  }

  function startPreparing({ order, etag }: Opened) {
    changeStatus.mutate(
      {
        orderId: order.id ?? "",
        data: { status: "PREPARING" },
        headers: { "If-Match": etag },
      },
      { onSuccess: reload },
    );
  }

  return (
    <>
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead
                  key={header.id}
                  aria-sort={sortNames[header.column.getIsSorted() || "none"]}
                >
                  {header.column.getCanSort() ? (
                    <Button
                      variant="ghost"
                      onClick={header.column.getToggleSortingHandler()}
                    >
                      <table.FlexRender header={header} />
                    </Button>
                  ) : (
                    <table.FlexRender header={header} />
                  )}
                </TableHead>
              ))}
              <TableHead>Next step</TableHead>
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.original.id}>
              {row.getAllCells().map((cell) => (
                <TableCell key={cell.id}>
                  <table.FlexRender cell={cell} />
                </TableCell>
              ))}
              <TableCell>
                {statusNames[row.original.status ?? ""] === "New" && (
                  <Button size="sm" onClick={() => open(row.original)}>
                    Start preparing
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog
        open={!!opened}
        onOpenChange={(isOpen) => !isOpen && setOpened(undefined)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Start preparing {opened?.order.orderNumber}?
            </DialogTitle>
            <DialogDescription>
              The guest sees that their order is being made.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              disabled={changeStatus.isPending}
              onClick={() => opened && startPreparing(opened)}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={changeStatus.error?.isStale === true}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Someone else changed this order</AlertDialogTitle>
            <AlertDialogDescription>
              Reload to see it as it is now.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={reload}>Reload</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

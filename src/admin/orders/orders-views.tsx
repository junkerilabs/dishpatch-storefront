"use client";

import { MonitorIcon } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/components/admin/button";
import { Segmented } from "@/components/admin/segmented";
import { adminHref } from "../locations";
import { useListParams } from "../use-list-params";

/** Open or past orders, and the way to the kitchen's own view. */
export function OrdersViews({
  view,
  open,
}: {
  view: "open" | "past";
  /** How many orders are open, once known. */
  open: number | undefined;
}) {
  // Only these stay in the address: each view has filters of its own.
  const { params, go } = useListParams({ filters: ["view"] });
  return (
    <>
      <Segmented
        label="Active or past orders"
        value={view}
        onChange={(next) =>
          go({ q: "", filters: { view: next === "past" ? "past" : "" } })
        }
        options={[
          {
            value: "open",
            label: open === undefined ? "Active" : `Active ${open}`,
          },
          { value: "past", label: "Past" },
        ]}
      />
      <Link
        href={adminHref("/orders/kitchen", params.filters.location)}
        className={buttonClass("outline", false, "max-md:hidden")}
      >
        <MonitorIcon aria-hidden="true" className="size-[18px]" />
        Kitchen view
      </Link>
    </>
  );
}

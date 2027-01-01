"use client";

import {
  MonitorIcon,
  ShoppingBagIcon,
  StoreIcon,
  TruckIcon,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button, buttonClass } from "@/components/admin/button";
import { Card, Mono } from "@/components/admin/card";
import { Chip, type ChipTone } from "@/components/admin/chip";
import { FilterSelect, SearchBox } from "@/components/admin/filters";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Segmented } from "@/components/admin/segmented";

type Row = {
  number: string;
  guest: string;
  kind: "Pickup" | "Delivery" | "At the till";
  items: string;
  when: string;
  total: string;
  paid: string;
  status: string;
  tone: ChipTone;
};

const rows: Row[] = [
  {
    number: "A-098",
    guest: "Asha Karki",
    kind: "Pickup",
    items: "2 × Chicken momo, 1 × Masala chiya",
    when: "Today, 12:42 PM",
    total: "$28.10",
    paid: "Card",
    status: "Picked up",
    tone: "ok",
  },
  {
    number: "A-097",
    guest: "Jon Reyes",
    kind: "Delivery",
    items: "1 × Dal bhat thali, 1 × Thukpa",
    when: "Today, 12:15 PM",
    total: "$41.75",
    paid: "Card",
    status: "Delivered",
    tone: "ok",
  },
  {
    number: "A-096",
    guest: "Mei Tan",
    kind: "Pickup",
    items: "3 × Chicken momo",
    when: "Today, 11:58 AM",
    total: "$37.50",
    paid: "Card",
    status: "Cancelled",
    tone: "bad",
  },
  {
    number: "A-091",
    guest: "Walk-in",
    kind: "At the till",
    items: "1 × Thukpa, 2 × Masala chiya",
    when: "Yesterday, 8:20 PM",
    total: "$20.00",
    paid: "Cash",
    status: "Picked up",
    tone: "ok",
  },
  {
    number: "A-088",
    guest: "Noor Haddad",
    kind: "Delivery",
    items: "2 × Dal bhat thali",
    when: "Yesterday, 7:46 PM",
    total: "$44.90",
    paid: "Card",
    status: "Part refunded",
    tone: "warn",
  },
  {
    number: "A-081",
    guest: "Asha Karki",
    kind: "Pickup",
    items: "1 × Chicken momo, 1 × Dal bhat thali",
    when: "Wed, Dec 30, 6:05 PM",
    total: "$34.60",
    paid: "Card",
    status: "Picked up",
    tone: "ok",
  },
  {
    number: "A-064",
    guest: "Sam Ortiz",
    kind: "Pickup",
    items: "4 × Chicken momo",
    when: "Mon, Dec 28, 1:10 PM",
    total: "$50.00",
    paid: "Cash",
    status: "Picked up",
    tone: "ok",
  },
];
const kinds = {
  Pickup: ShoppingBagIcon,
  Delivery: TruckIcon,
  "At the till": StoreIcon,
};

function Kind({ kind }: { kind: Row["kind"] }) {
  const Icon = kinds[kind];
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <Icon aria-hidden="true" className="size-3.5" />
      {kind}
    </span>
  );
}

const OrderLink = ({ row }: { row: Row }) => (
  <Link
    href="/admin/orders"
    className="inline-flex min-h-6 items-center underline underline-offset-[3px]"
  >
    <Mono className="text-base font-bold">#{row.number}</Mono>
  </Link>
);

export function IdeaOrders() {
  const search = useSearchParams().get("q") ?? "";
  const shown = rows.filter((row) =>
    row.guest.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <PageMain>
      <PageHeader title="Orders">
        <Segmented
          label="Which orders"
          value="past"
          onChange={() => {}}
          options={[
            { value: "open", label: "Open 5" },
            { value: "past", label: "Past" },
          ]}
        />
        <Link
          href="/admin/orders/kitchen"
          className={buttonClass("outline", false, "max-md:hidden")}
        >
          <MonitorIcon aria-hidden="true" className="size-[18px]" />
          Kitchen view
        </Link>
      </PageHeader>
      <Card aria-label="Past orders">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <SearchBox
            label="Search past orders"
            placeholder="Name, phone or order number"
            value={search}
            onSearch={() => {}}
          />
          <span className="flex flex-wrap gap-2 max-md:w-full max-md:[&>*]:min-w-0 max-md:[&>*]:flex-1">
            <FilterSelect aria-label="Days" defaultValue="Last 7 days">
              <option>Last 7 days</option>
            </FilterSelect>
            <FilterSelect aria-label="Status" defaultValue="Any status">
              <option>Any status</option>
            </FilterSelect>
            <FilterSelect
              aria-label="Kind"
              defaultValue="Any kind"
              className="max-md:hidden"
            >
              <option>Any kind</option>
            </FilterSelect>
          </span>
        </div>
        <table className="dp-table max-md:hidden">
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col">Guest</th>
              <th scope="col">Items</th>
              <th scope="col">Placed</th>
              <th scope="col" className="num">
                Total
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.number}>
                <td>
                  <OrderLink row={row} />
                  <span className="text-mut block text-[13px]">
                    <Kind kind={row.kind} />
                  </span>
                </td>
                <td className="whitespace-nowrap">
                  <b className="text-[15px]">{row.guest}</b>
                </td>
                <td>{row.items}</td>
                <td className="whitespace-nowrap">{row.when}</td>
                <td className="num">
                  <b className="text-[15px]">{row.total}</b>
                  <span className="text-mut block text-[13px]">{row.paid}</span>
                </td>
                <td>
                  <Chip tone={row.tone}>{row.status}</Chip>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="m-0 list-none p-0 text-sm md:hidden">
          {shown.map((row) => (
            <li
              key={row.number}
              className="border-line grid gap-0.5 border-t px-4 py-3"
            >
              <span className="flex items-center justify-between gap-2">
                <OrderLink row={row} />
                <Chip tone={row.tone}>{row.status}</Chip>
              </span>
              <span className="flex justify-between gap-2 text-[15px]">
                <b>{row.guest}</b>
                <b className="tabular-nums">{row.total}</b>
              </span>
              <span className="text-mut flex flex-wrap justify-between gap-x-3 text-[13px]">
                <Kind kind={row.kind} />
                <span>{row.when}</span>
              </span>
            </li>
          ))}
        </ul>
        {search ? null : (
          <div className="border-line flex items-center justify-center border-t px-4 py-2">
            <Button variant="ghost">Show more</Button>
          </div>
        )}
      </Card>
    </PageMain>
  );
}

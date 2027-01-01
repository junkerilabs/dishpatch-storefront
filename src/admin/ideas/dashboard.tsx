"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  CreditCardIcon,
  type LucideIcon,
  PrinterIcon,
  ReceiptTextIcon,
  StarIcon,
  UtensilsIcon,
} from "lucide-react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { buttonClass, linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Segmented } from "@/components/admin/segmented";
import { type ChartConfig, ChartContainer } from "@/components/ui/chart";

const needs: {
  icon: LucideIcon;
  tone: string;
  title: string;
  line: string;
  act: string;
}[] = [
  {
    icon: PrinterIcon,
    tone: "bg-badbg text-badtx",
    title: "Kitchen printer is offline",
    line: "Since 11:20 AM",
    act: "Check printer",
  },
  {
    icon: UtensilsIcon,
    tone: "bg-warnbg text-warntx",
    title: "3 dishes sold out",
    line: "Thukpa, Chili momo, Sel roti",
    act: "See dishes",
  },
  {
    icon: StarIcon,
    tone: "bg-infobg text-infotx",
    title: "2 reviews to answer",
    line: "The oldest is from Wednesday",
    act: "Answer",
  },
  {
    icon: CreditCardIcon,
    tone: "bg-warnbg text-warntx",
    title: "1 payment to check",
    line: "Order #A-092",
    act: "Look",
  },
];

const stats: {
  label: string;
  value: string;
  up?: boolean;
  change?: string;
  before: string;
  good?: boolean;
}[] = [
  {
    label: "Sales",
    value: "$412.50",
    up: true,
    change: "9%",
    good: true,
    before: "$380.00",
  },
  {
    label: "Orders",
    value: "18",
    up: true,
    change: "13%",
    good: true,
    before: "16",
  },
  {
    label: "Average order",
    value: "$22.92",
    up: false,
    change: "3%",
    good: false,
    before: "$23.75",
  },
  {
    label: "Ready in",
    value: "18 min",
    up: false,
    change: "2 min",
    good: true,
    before: "20 min",
  },
];
const hours = [
  ["11 AM", 42],
  ["12 PM", 118],
  ["1 PM", 96],
  ["2 PM", 31],
  ["3 PM", 12],
  ["4 PM", 24],
  ["5 PM", 89.5],
].map(([hour, sales]) => ({ hour, sales }));
const best = [
  ["Chicken momo", "14", "$175.00"],
  ["Dal bhat thali", "6", "$114.00"],
  ["Thukpa", "4", "$56.00"],
  ["Masala chiya", "9", "$31.50"],
];
const ways = [
  ["Pickup", "12", "$260.50"],
  ["Delivery", "6", "$152.00"],
];
const guests = [
  ["Came back", "13", "$301.00"],
  ["New", "5", "$111.50"],
];
const chart = {
  sales: { label: "Sales", color: "var(--chart-1)" },
} satisfies ChartConfig;

export function IdeaDashboard() {
  return (
    <PageMain>
      <PageHeader title="Dashboard" sub="Compared with last Friday">
        <Segmented
          label="Period"
          value="today"
          onChange={() => {}}
          options={[
            { value: "today", label: "Today" },
            { value: "7", label: "7 days" },
            { value: "30", label: "30 days" },
          ]}
        />
      </PageHeader>

      <Card aria-labelledby="needs">
        <CardHead id="needs" title="Needs you" />
        <ul className="m-0 grid list-none p-0 lg:grid-cols-2">
          {needs.map(({ icon: Icon, tone, title, line, act }) => (
            <li
              key={title}
              className="border-line flex items-center gap-3 border-t px-4 py-2.5 lg:odd:border-r"
            >
              <span
                className={`flex size-10 flex-none items-center justify-center rounded-md ${tone}`}
              >
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block leading-[1.3]">{title}</b>
                <span className="text-mut block truncate text-[13px]">
                  {line}
                </span>
              </span>
              <Link href="/admin" className={buttonClass("outline", true)}>
                {act}
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="flex items-center gap-3 px-4 py-2">
        <ReceiptTextIcon aria-hidden="true" className="size-5" />
        <b className="flex-1">5 open orders</b>
        <Link href="/admin/orders" className={linkClass}>
          See orders
        </Link>
      </Card>

      <dl className="bg-card border-line m-0 grid grid-cols-2 overflow-hidden rounded-lg border lg:grid-cols-4">
        {stats.map((stat) => {
          const Arrow = stat.up ? ArrowUpIcon : ArrowDownIcon;
          return (
            <div
              key={stat.label}
              className="border-line -mt-px -ml-px border-t border-l px-5 py-4 max-md:px-4"
            >
              <dt className="text-mut text-xs font-bold tracking-[0.1em] uppercase">
                {stat.label}
              </dt>
              <dd className="font-heading m-0 mt-1 text-[28px] leading-[1.08] font-extrabold tracking-[-0.025em] tabular-nums max-md:text-2xl">
                {stat.value}
              </dd>
              <dd className="m-0 mt-1 flex flex-wrap items-center gap-x-1.5 text-[13px]">
                <b
                  className={`inline-flex items-center gap-0.5 ${stat.good ? "text-oktx" : "text-badtx"}`}
                >
                  <Arrow aria-hidden="true" className="size-3.5" />
                  {stat.change}
                </b>
                <span className="text-mut">from {stat.before}</span>
              </dd>
            </div>
          );
        })}
      </dl>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHead title="Sales by hour" />
          <div className="grid grid-cols-[minmax(0,1fr)] px-4 pb-4">
            <ChartContainer config={chart} className="aspect-auto h-52 w-full">
              <BarChart data={hours}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="hour" tickLine={false} axisLine={false} />
                <Bar
                  dataKey="sales"
                  fill="var(--color-sales)"
                  radius={3}
                  isAnimationActive={false}
                />
              </BarChart>
            </ChartContainer>
          </div>
        </Card>
        <Card className="min-w-0">
          <CardHead title="Best sellers" />
          <table className="dp-table">
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col" className="num">
                  Sold
                </th>
                <th scope="col" className="num">
                  Sales
                </th>
              </tr>
            </thead>
            <tbody>
              {best.map(([name, sold, sales]) => (
                <tr key={name}>
                  <td>
                    <b>{name}</b>
                  </td>
                  <td className="num">{sold}</td>
                  <td className="num">{sales}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="min-w-0">
          <CardHead title="Pickup and delivery" />
          <table className="dp-table">
            <thead>
              <tr>
                <th scope="col">How</th>
                <th scope="col" className="num">
                  Orders
                </th>
                <th scope="col" className="num">
                  Sales
                </th>
              </tr>
            </thead>
            <tbody>
              {ways.map(([name, orders, sales]) => (
                <tr key={name}>
                  <td>
                    <b>{name}</b>
                  </td>
                  <td className="num">{orders}</td>
                  <td className="num">{sales}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="min-w-0">
          <CardHead title="Guests" />
          <table className="dp-table">
            <thead>
              <tr>
                <th scope="col">Who</th>
                <th scope="col" className="num">
                  Orders
                </th>
                <th scope="col" className="num">
                  Sales
                </th>
              </tr>
            </thead>
            <tbody>
              {guests.map(([name, orders, sales]) => (
                <tr key={name}>
                  <td>
                    <b>{name}</b>
                  </td>
                  <td className="num">{orders}</td>
                  <td className="num">{sales}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </PageMain>
  );
}

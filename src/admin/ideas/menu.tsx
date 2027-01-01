"use client";

import {
  EllipsisIcon,
  ExternalLinkIcon,
  ImageIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { Button, IconButton, LinkButton } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { SearchBox } from "@/components/admin/filters";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Segmented } from "@/components/admin/segmented";
import { Switch } from "@/components/admin/switch";

const categories: [string, number][] = [
  ["All dishes", 24],
  ["Sold out", 3],
  ["Momo", 6],
  ["Noodles and rice", 5],
  ["Thali", 4],
  ["Snacks", 4],
  ["Drinks", 5],
];
const dishes: {
  name: string;
  line: string;
  price: string;
  out?: string;
  picked?: boolean;
}[] = [
  {
    name: "Steamed chicken momo",
    line: "Ten pieces, tomato achar",
    price: "$12.50",
  },
  {
    name: "Jhol momo",
    line: "In a warm sesame broth",
    price: "$13.50",
    picked: true,
  },
  {
    name: "Fried pork momo",
    line: "Crisp base, ginger",
    price: "$13.00",
    picked: true,
  },
  {
    name: "Vegetable momo",
    line: "Cabbage, paneer, coriander",
    price: "$11.50",
  },
  {
    name: "Chili momo",
    line: "Peppers, onion, chili sauce",
    price: "$13.50",
    out: "Sold out until tomorrow",
  },
  {
    name: "Momo party tray",
    line: "Thirty pieces, three sauces",
    price: "$32.00",
    picked: true,
  },
];

export function IdeaMenu() {
  return (
    <PageMain>
      <PageHeader title="Menu">
        <Button variant="outline">
          <ExternalLinkIcon aria-hidden="true" className="size-[18px]" />
          Preview
        </Button>
        <Button variant="primary">
          <PlusIcon aria-hidden="true" className="size-[18px]" />
          Add item
        </Button>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Segmented
          label="Which menu"
          value="shared"
          onChange={() => {}}
          options={[
            { value: "shared", label: "Every location" },
            { value: "own", label: "Downtown only" },
          ]}
        />
        <Segmented
          label="Menu parts"
          value="items"
          onChange={() => {}}
          options={[
            { value: "items", label: "Items" },
            { value: "groups", label: "Option groups" },
            { value: "archived", label: "Archived" },
          ]}
        />
        <span className="flex-1 max-md:hidden" />
        <SearchBox
          label="Search the menu"
          placeholder="Search the menu"
          value=""
          onSearch={() => {}}
        />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        {/* On a phone the categories are one row that slides, so the dishes come first. */}
        <ul className="lg:bg-card lg:border-line m-0 flex list-none gap-1.5 overflow-x-auto p-0 max-lg:-mx-4 max-lg:px-4 lg:grid lg:gap-0.5 lg:rounded-lg lg:border lg:p-2.5">
          {categories.map(([name, count]) => {
            const here = name === "Momo";
            return (
              <li key={name} className="flex-none">
                <button
                  type="button"
                  aria-current={here ? "true" : undefined}
                  className={`flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-3 font-semibold whitespace-nowrap max-lg:border ${here ? "bg-ink text-paper border-ink" : "text-ink max-lg:bg-card max-lg:border-line lg:bg-transparent"}`}
                >
                  {name}
                  <span
                    className={
                      name === "Sold out"
                        ? "bg-badbg text-badtx rounded px-1.5 text-[13px] font-bold"
                        : "text-[13px] font-bold opacity-80"
                    }
                  >
                    {count}
                  </span>
                </button>
              </li>
            );
          })}
          <li className="max-lg:hidden">
            <Button variant="ghost" small className="w-full justify-start">
              <PlusIcon aria-hidden="true" className="size-[18px]" />
              Add category
            </Button>
          </li>
        </ul>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <Card aria-label="Momo">
            <div className="flex items-center gap-4 pr-4">
              <label className="flex min-h-12 flex-1 cursor-pointer items-center gap-3 px-4">
                <input type="checkbox" className="accent-ink size-5" />
                <b className="text-[17px]">Momo</b>
              </label>
              <LinkButton className="max-md:hidden">Change order</LinkButton>
              <LinkButton>Edit category</LinkButton>
            </div>
            <ul className="m-0 list-none p-0">
              {dishes.map((dish) => (
                <li
                  key={dish.name}
                  className={`border-line flex items-center gap-3 border-t py-2 pr-2 pl-4 ${dish.picked ? "bg-soft" : ""}`}
                >
                  <input
                    type="checkbox"
                    aria-label={`Choose ${dish.name}`}
                    defaultChecked={dish.picked}
                    className="accent-ink size-5 flex-none"
                  />
                  <span
                    className={`text-mut flex size-[52px] flex-none items-center justify-center rounded-md max-md:hidden ${dish.picked ? "bg-card" : "bg-soft"}`}
                  >
                    <ImageIcon aria-hidden="true" className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className="block leading-[1.3]">{dish.name}</b>
                    <span className="text-mut block truncate text-[13px] max-md:hidden">
                      {dish.line}
                    </span>
                    {dish.out ? (
                      <Chip tone="bad" className="mt-1">
                        {dish.out}
                      </Chip>
                    ) : null}
                  </span>
                  <span className="text-right font-bold tabular-nums">
                    {dish.price}
                  </span>
                  <Switch label={`${dish.name} in stock`} checked={!dish.out} />
                  <IconButton
                    label={`More for ${dish.name}`}
                    className="border-0 bg-transparent max-md:hidden"
                  >
                    <EllipsisIcon aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
          </Card>

          {/* One press for every chosen dish. */}
          <section
            aria-label="Chosen dishes"
            className="bg-ink text-paper sticky bottom-4 flex items-center gap-2 rounded-lg p-2.5 pl-4 max-md:bottom-[74px]"
          >
            <b className="flex-1 whitespace-nowrap">3 chosen</b>
            <Button variant="primary" small>
              Sold out today
            </Button>
            <Button variant="outline" small>
              In stock
            </Button>
            <IconButton
              label="Clear"
              className="text-paper border-0 bg-transparent hover:bg-white/[0.14] max-md:hidden"
            >
              <XIcon aria-hidden="true" />
            </IconButton>
          </section>
        </div>
      </div>
    </PageMain>
  );
}

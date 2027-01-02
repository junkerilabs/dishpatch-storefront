"use client";

import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  archiveAutomaticDiscount,
  restoreAutomaticDiscount,
  useListAutomaticDiscounts,
} from "@/api/generated/endpoints/automatic-discount-controller/automatic-discount-controller";
import type { AutomaticDiscountResponse } from "@/api/generated/model";
import { buttonClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { type Column, DataTable } from "@/components/admin/data-table";
import { Notice } from "@/components/admin/notice";
import { Pager } from "@/components/admin/pager";
import { Segmented } from "@/components/admin/segmented";
import { Switch } from "@/components/admin/switch";
import { versionTag } from "../menu/menu-rules";
import {
  dealWords,
  discountProblem,
  whenWords,
  whereWords,
} from "./discount-rules";
import type { Words } from "./promo-rules";

/** A saved discount's terms, for the words about it. */
const termsOf = (saved: AutomaticDiscountResponse) => ({
  ...saved,
  type: saved.type ?? "PERCENT_OFF",
  onWebsite: saved.onWebsite ?? true,
  onTill: saved.onTill ?? true,
});

/** The discounts that come off an order by themselves, for an owner. */
export function DiscountsCard({
  ready,
  words,
  view,
  page,
  href,
  onView,
}: {
  ready: boolean;
  words: Words;
  view: "on" | "off";
  /** Numbered from 1. */
  page: number;
  href: (page: number) => string;
  onView: (view: "on" | "off") => void;
}) {
  const queries = useQueryClient();
  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const list = useListAutomaticDiscounts(
    { archived: view === "off", page: page - 1, size: 20 },
    { query: { enabled: ready } },
  );
  const discounts = list.data?.data.content;

  async function turn(discount: AutomaticDiscountResponse, on: boolean) {
    setBusy(discount.id);
    setProblem(undefined);
    try {
      const version = ifMatch(versionTag(discount));
      if (on) await restoreAutomaticDiscount(discount.id ?? "", version);
      else await archiveAutomaticDiscount(discount.id ?? "", version);
    } catch (error) {
      setProblem(discountProblem(error));
    } finally {
      await queries.invalidateQueries({
        predicate: ({ queryKey }) =>
          typeof queryKey[0] === "string" &&
          queryKey[0].startsWith("/api/v1/automatic-discounts"),
      });
      setBusy(undefined);
    }
  }

  const columns: Column<AutomaticDiscountResponse>[] = [
    {
      id: "name",
      header: "Name",
      cell: (discount) => (
        <Link
          href={`/admin/promos/discounts/${discount.id}`}
          className="font-bold underline underline-offset-[3px]"
        >
          {discount.name}
        </Link>
      ),
    },
    {
      id: "offer",
      header: "Discount",
      cell: (discount) => {
        const where = whereWords(termsOf(discount), words);
        return (
          <div className="min-w-0">
            <p>{dealWords(termsOf(discount), words)}</p>
            {where.length > 0 ? (
              <p className="text-mut text-[13px]">{where.join(" · ")}</p>
            ) : null}
          </div>
        );
      },
    },
    {
      id: "when",
      header: "When",
      cell: (discount) => whenWords(termsOf(discount)),
    },
    {
      id: "on",
      header: "On",
      cell: (discount) => (
        <Switch
          label={discount.name ?? "Discount"}
          checked={!discount.archivedAt}
          disabled={busy !== undefined}
          onClick={() => void turn(discount, Boolean(discount.archivedAt))}
        />
      ),
    },
  ];

  return (
    <Card aria-labelledby="automatic-discounts">
      <CardHead id="automatic-discounts" title="Automatic discounts">
        <span className="flex shrink-99 flex-wrap items-center justify-end gap-3">
          <Segmented
            label="Which discounts"
            value={view}
            onChange={onView}
            options={[
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
          />
          <Link
            href="/admin/promos/discounts/new"
            className={buttonClass("outline", true)}
          >
            <PlusIcon aria-hidden="true" className="size-4" />
            Create discount
          </Link>
        </span>
      </CardHead>
      {problem ? (
        <div className="px-4 pb-3">
          <Notice tone="bad" title="That did not work">
            <p>{problem}</p>
          </Notice>
        </div>
      ) : null}
      <DataTable
        label="Automatic discounts"
        columns={columns}
        rows={discounts}
        rowKey={(discount, index) => discount.id ?? String(index)}
        loading={list.isPending}
        error={list.error ?? undefined}
        onRetry={() => list.refetch()}
        empty={
          view === "off"
            ? "No discounts are off."
            : "No automatic discounts yet."
        }
      />
      {(list.data?.data.page?.totalPages ?? 1) > 1 ? (
        <Pager
          page={list.data?.data.page}
          shown={discounts?.length ?? 0}
          noun="discounts"
          href={href}
        />
      ) : null}
    </Card>
  );
}

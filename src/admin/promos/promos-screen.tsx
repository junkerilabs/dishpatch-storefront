"use client";

import { useQueries, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  archiveCoupon,
  restoreCoupon,
  useListCoupons,
} from "@/api/generated/endpoints/coupon-controller/coupon-controller";
import { getGetCouponStatsQueryOptions } from "@/api/generated/endpoints/coupon-report-controller/coupon-report-controller";
import type { CouponResponse } from "@/api/generated/model";
import { buttonClass, linkClass } from "@/components/admin/button";
import { Card, CardHead, Mono } from "@/components/admin/card";
import { type Column, DataTable } from "@/components/admin/data-table";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Pager } from "@/components/admin/pager";
import { Segmented } from "@/components/admin/segmented";
import { Switch } from "@/components/admin/switch";
import { versionTag } from "../menu/menu-rules";
import { RewardsProgram } from "../rewards/rewards-program";
import { DiscountsCard } from "./discounts-card";
import {
  codeStats,
  discountWords,
  endsWords,
  limitWords,
  offerWords,
  promoProblem,
  standing,
  termsOf,
} from "./promo-rules";
import { usePromoSetting } from "./use-promo-setting";

const pageSize = 20;
const standingWords = {
  on: undefined,
  off: undefined,
  soon: "Not started yet",
  ended: "Ended",
  spent: "Every use is taken",
} as const;

/** Rewards and promos: the rewards program, then the promo codes. */
export function PromosScreen() {
  const { owner, signedIn, ready, timeZone, words } = usePromoSetting();
  const queries = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  // Read from the address each time, so a link to a view is always followed.
  const view = search.get("view") === "off" ? "off" : "on";
  const page = Math.max(1, Number(search.get("page")) || 1);
  const href = (patch: { view?: "on" | "off"; page?: number }) => {
    const next = new URLSearchParams(search);
    const to = { view, page: 1, ...patch };
    if (to.view === "off") next.set("view", "off");
    else next.delete("view");
    if (to.page > 1) next.set("page", String(to.page));
    else next.delete("page");
    const query = next.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  // The discounts without a code page and switch apart from the codes.
  const discountView = search.get("discounts") === "off" ? "off" : "on";
  const discountPage = Math.max(1, Number(search.get("discountPage")) || 1);
  const discountHref = (to: { view: "on" | "off"; page: number }) => {
    const next = new URLSearchParams(search);
    if (to.view === "off") next.set("discounts", "off");
    else next.delete("discounts");
    if (to.page > 1) next.set("discountPage", String(to.page));
    else next.delete("discountPage");
    const query = next.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [said, setSaid] = useState("");

  const list = useListCoupons(
    { archived: view === "off", page: page - 1, size: pageSize },
    { query: { enabled: owner && ready } },
  );
  const codes = list.data?.data.content;
  const stats = useQueries({
    queries: (codes ?? []).map((code) => ({
      ...getGetCouponStatsQueryOptions(code.id ?? ""),
      enabled: owner,
    })),
  });
  const statsOf = (code: CouponResponse) =>
    codeStats(
      stats[(codes ?? []).findIndex((entry) => entry.id === code.id)]?.data
        ?.data,
    );

  const refresh = () =>
    queries.invalidateQueries({
      predicate: ({ queryKey }) =>
        typeof queryKey[0] === "string" &&
        queryKey[0].startsWith("/api/v1/coupons"),
    });

  /** The board's switch. The backend archives and restores; so does this. */
  async function turn(code: CouponResponse, on: boolean) {
    setBusy(code.id);
    setProblem(undefined);
    try {
      const version = ifMatch(versionTag(code));
      if (on) await restoreCoupon(code.id ?? "", version);
      else await archiveCoupon(code.id ?? "", version);
      setSaid(
        on
          ? `${code.code} is on again. Orders can use it.`
          : `${code.code} is switched off. No order can use it; it is under “Switched off”.`,
      );
    } catch (error) {
      setProblem(promoProblem(error));
    } finally {
      await refresh();
      setBusy(undefined);
    }
  }

  const now = new Date();
  const columns: Column<CouponResponse>[] = [
    {
      id: "code",
      header: "Code",
      cell: (code) => (
        <Link
          href={`/admin/promos/codes/${code.id}`}
          className="underline underline-offset-[3px]"
        >
          <Mono className="font-bold">{code.code}</Mono>
        </Link>
      ),
    },
    {
      id: "offer",
      header: "What guests get",
      cell: (code) => {
        const terms = termsOf(code);
        const limits = limitWords(terms, words);
        return (
          <div className="min-w-0">
            <p className="font-bold">{offerWords(terms, words)}</p>
            {limits.length > 0 ? (
              <p className="text-mut text-[13px]">{limits.join(" · ")}</p>
            ) : null}
          </div>
        );
      },
    },
    {
      id: "used",
      header: "Used",
      numeric: true,
      cell: (code) => {
        const used = (code.usesCount ?? 0).toLocaleString("en-US");
        return code.maxUses
          ? `${used} of ${code.maxUses.toLocaleString("en-US")}`
          : used;
      },
    },
    {
      id: "discounts",
      header: "Discounts given",
      numeric: true,
      cell: (code) => {
        const numbers = statsOf(code);
        return numbers ? discountWords(numbers) : "…";
      },
    },
    {
      id: "ends",
      header: "Ends",
      cell: (code) => {
        const state = standingWords[standing(code, now)];
        return (
          <div>
            <p>{endsWords(code, now, timeZone)}</p>
            {state && state !== "Ended" ? (
              <p className="text-mut text-[13px]">{state}</p>
            ) : null}
          </div>
        );
      },
    },
    {
      id: "on",
      header: "On",
      cell: (code) => (
        <Switch
          label={
            code.archivedAt
              ? `${code.code} is off. Switch it on to bring it back`
              : `${code.code} is on. Switching it off archives it`
          }
          checked={!code.archivedAt}
          disabled={busy !== undefined}
          onClick={() => turn(code, Boolean(code.archivedAt))}
        />
      ),
    },
    {
      id: "actions",
      header: "Actions",
      hiddenHeader: true,
      cell: (code) => (
        <span className="flex flex-wrap justify-end gap-x-4 gap-y-1">
          <Link href={`/admin/promos/codes/${code.id}`} className={linkClass}>
            Edit<span className="sr-only"> {code.code}</span>
          </Link>
          <Link
            href={`/admin/promos/codes/${code.id}#uses`}
            className={linkClass}
          >
            Uses<span className="sr-only"> of {code.code}</span>
          </Link>
        </span>
      ),
    },
  ];

  return (
    <PageMain>
      <PageHeader
        title="Rewards and promos"
        sub="Bring guests back without giving a cut to anyone"
      >
        {owner ? (
          <Link
            href="/admin/promos/codes/new"
            className={buttonClass("primary")}
          >
            <PlusIcon aria-hidden="true" className="size-[18px]" />
            New promo code
          </Link>
        ) : null}
      </PageHeader>
      <RewardsProgram
        owner={owner}
        ready={ready && signedIn}
        timeZone={timeZone}
        currency={words.currency}
        itemName={words.itemName}
        locationName={words.locationName}
      >
        {/* biome-ignore lint/complexity/noUselessFragments: one child, so nothing here starts over once the program is read */}
        <>
          {owner ? (
            <DiscountsCard
              ready={ready}
              words={words}
              view={discountView}
              page={discountPage}
              href={(number) =>
                discountHref({ view: discountView, page: number })
              }
              onView={(next) =>
                router.push(discountHref({ view: next, page: 1 }))
              }
            />
          ) : null}
          {signedIn && !owner ? (
            <Notice tone="info" title="Promo codes are an owner’s to set up">
              <p>
                A code gives money away across the whole business, so only an
                owner makes and changes them. Ask an owner if a code needs
                changing.
              </p>
            </Notice>
          ) : (
            <Card aria-labelledby="promo-codes">
              <CardHead
                id="promo-codes"
                title="Promo codes"
                sub="Switching a code off archives it: no order can use it, and past orders keep their discount. Switch it on to bring it back."
              >
                <Segmented
                  label="Which codes"
                  value={view}
                  onChange={(next) => router.push(href({ view: next }))}
                  options={[
                    { value: "on", label: "On" },
                    { value: "off", label: "Switched off" },
                  ]}
                />
              </CardHead>
              <p aria-live="polite" className="sr-only">
                {said}
              </p>
              {problem ? (
                <div className="px-4 pb-3">
                  <Notice tone="bad" title="That did not work">
                    <p>{problem}</p>
                  </Notice>
                </div>
              ) : null}
              <DataTable
                label={
                  view === "off" ? "Switched-off promo codes" : "Promo codes"
                }
                columns={columns}
                rows={codes}
                rowKey={(code, index) => code.id ?? String(index)}
                loading={list.isPending && owner}
                error={list.error ?? undefined}
                onRetry={() => list.refetch()}
                empty={
                  view === "off"
                    ? "No code is switched off."
                    : "No promo codes yet. “New promo code” makes the first one."
                }
              />
              <Pager
                page={list.data?.data.page}
                shown={codes?.length ?? 0}
                noun="promo codes"
                href={(number) => href({ page: number })}
              />
            </Card>
          )}
        </>
      </RewardsProgram>
    </PageMain>
  );
}

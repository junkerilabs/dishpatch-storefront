"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import {
  changeGiftCardSettings,
  getGetGiftCardSettingsQueryKey,
  useGetGiftCardReport,
  useGetGiftCardSettings,
  useListGiftCards,
} from "@/api/generated/endpoints/gift-card-office-controller/gift-card-office-controller";
import type {
  GiftCardResponse,
  GiftCardSettingsResponse,
} from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Card, CardHead, Mono } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { type Column, DataTable } from "@/components/admin/data-table";
import { SearchBox } from "@/components/admin/filters";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Pager } from "@/components/admin/pager";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Segmented } from "@/components/admin/segmented";
import { StatBand } from "@/components/admin/stat-band";
import { Switch } from "@/components/admin/switch";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { adminHref, useMyLocations, useScreenLocation } from "../locations";
import { refused, useSave } from "../menu/menu-dialogs";
import { atLeast } from "../permissions";
import { rangeOf, todayIn } from "../reports/reports-rules";
import { useListParams } from "../use-list-params";
import { giftCardProblem, reportStats, standing } from "./gift-card-rules";

const pageSize = 25;
const sortable = ["createdAt", "balance"];
const periods = [
  { value: "1", label: "Today" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "365", label: "1 year" },
] as const;

/** The restaurant's gift cards: whether tills sell them, what they did, and each one. */
export function GiftCardsScreen() {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const owner = atLeast(profile, "OWNER");
  const { location, ready } = useScreenLocation();
  const { locations } = useMyLocations(profile);
  // A card is the whole restaurant's. What it did is counted where it was.
  const place = location ?? locations[0];

  return (
    <PageMain>
      <PageHeader title="Gift cards" />
      <Selling owner={owner} />
      {ready && place ? <Report key={place.id} location={place} /> : null}
      <Cards locationId={location?.id} timeZone={place?.timeZone} />
    </PageMain>
  );
}

/** The owner's switch. */
function Selling({ owner }: { owner: boolean }) {
  const settings = useGetGiftCardSettings();
  const saved = settings.data?.data;
  if (settings.error)
    return (
      <ProblemNotice
        title="Gift card settings could not be loaded"
        error={settings.error}
        onRetry={() => void settings.refetch()}
      />
    );
  return (
    <Card className="divide-line grid divide-y">
      <Sells
        id="at-tills"
        title="Sell gift cards at the till"
        owner={owner}
        setting="soldAtTills"
        saved={saved}
      >
        {!saved?.soldAtTills && saved?.takenAtTills
          ? "Existing gift cards still work."
          : "Gift cards never expire and have no fees."}
      </Sells>
      <Sells
        id="online"
        title="Sell gift cards on your website"
        owner={owner}
        setting="soldOnline"
        saved={saved}
      >
        Adds a Gift cards page at locations that take cards online.
      </Sells>
      {owner ? null : (
        <p className="text-mut p-4 text-sm sm:px-5">
          Only an owner can change this.
        </p>
      )}
    </Card>
  );
}

/** One place that sells them, with its switch. */
function Sells({
  id,
  title,
  owner,
  setting,
  saved,
  children,
}: {
  id: string;
  title: string;
  owner: boolean;
  setting: "soldAtTills" | "soldOnline";
  saved: GiftCardSettingsResponse | undefined;
  children: string;
}) {
  const queries = useQueryClient();
  const { busy, problem, save } = useSave(() => {}, giftCardProblem);
  const on = saved?.[setting] ?? false;
  return (
    <section
      aria-labelledby={id}
      className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5"
    >
      <div className="min-w-0 flex-[1_1_320px]">
        <h2 id={id} className="text-base font-bold">
          {title}
        </h2>
        <p className="text-mut text-sm">{children}</p>
        {refused(problem)}
      </div>
      <Switch
        label={title}
        checked={on}
        disabled={!owner || busy || !saved}
        onClick={() =>
          void save(async () => {
            const answer = await changeGiftCardSettings({ [setting]: !on });
            await queries.cancelQueries({
              queryKey: getGetGiftCardSettingsQueryKey(),
            });
            queries.setQueryData(getGetGiftCardSettingsQueryKey(), answer);
          })
        }
      />
    </section>
  );
}

/** What cards brought in and paid for at one location. */
function Report({
  location,
}: {
  location: { id?: string; name?: string; timeZone?: string };
}) {
  const [days, setDays] = useState<(typeof periods)[number]["value"]>("30");
  const report = useGetGiftCardReport(
    location.id ?? "",
    rangeOf(Number(days), todayIn(location.timeZone)),
    { query: { placeholderData: (before) => before } },
  );
  return (
    <section aria-labelledby="numbers" className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="numbers" className="text-base font-bold">
            {location.name ?? "This location"}
          </h2>
          <p className="text-mut text-sm">
            Gift cards count as sales when spent, not when sold.
          </p>
        </div>
        <Segmented
          label="Period"
          value={days}
          options={periods}
          onChange={setDays}
        />
      </div>
      {report.error ? (
        <ProblemNotice
          title="Report could not be loaded"
          error={report.error}
          onRetry={() => void report.refetch()}
        />
      ) : report.data ? (
        <StatBand label="Gift cards" stats={reportStats(report.data.data)} />
      ) : (
        <p role="status" className="text-mut">
          Loading…
        </p>
      )}
    </section>
  );
}

/** Every card, newest first. */
function Cards({
  locationId,
  timeZone,
}: {
  locationId: string | undefined;
  timeZone: string | undefined;
}) {
  const { params, href, go, replace } = useListParams({
    filters: ["view"],
    sortable,
    defaultSort: "createdAt,desc",
  });
  const blocked = params.filters.view === "blocked";
  const list = useListGiftCards(
    {
      ...(params.q ? { search: params.q } : {}),
      ...(blocked ? { blocked: true } : {}),
      page: params.page - 1,
      size: pageSize,
      sort: [params.sort ?? "createdAt,desc"],
    },
    { query: { placeholderData: (before) => before } },
  );
  const cards = list.data?.data.content;
  const columns: Column<GiftCardResponse>[] = [
    {
      id: "card",
      header: "Card",
      cell: (card) => (
        <Link
          href={adminHref(`/gift-cards/${card.id}`, locationId)}
          className="underline underline-offset-[3px]"
        >
          <Mono className="font-bold">
            <span className="sr-only">Gift card ending in</span>{" "}
            <span aria-hidden="true">…</span>
            {card.lastFour}
          </Mono>
        </Link>
      ),
    },
    {
      id: "recipient",
      header: "Recipient",
      cell: (card) => card.recipient ?? "—",
    },
    {
      id: "createdAt",
      header: "Sold",
      sortable: true,
      cell: (card) =>
        formatDate(card.soldAt, timeZone, {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
    },
    {
      id: "balance",
      header: "Balance",
      numeric: true,
      sortable: true,
      cell: (card) =>
        formatMoney({ amount: card.balance, currency: card.currency }),
    },
    {
      id: "standing",
      header: "Status",
      cell: (card) => {
        const { words, tone } = standing(card);
        return <Chip tone={tone}>{words}</Chip>;
      },
    },
  ];
  return (
    <Card aria-labelledby="cards" className="min-w-0">
      <CardHead id="cards" title="All gift cards" />
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
        <Segmented
          label="Status"
          value={blocked ? "blocked" : "all"}
          options={[
            { value: "all", label: "All" },
            { value: "blocked", label: "Blocked" },
          ]}
          onChange={(view) =>
            go({ filters: { view: view === "blocked" ? view : "" } })
          }
        />
        <SearchBox
          label="Search gift cards"
          placeholder="Last 4 or name"
          value={params.q}
          onSearch={(q) => replace({ q })}
        />
      </div>
      <DataTable
        label="Gift cards"
        columns={columns}
        rows={cards}
        rowKey={(card, index) => card.id ?? String(index)}
        sort={params.sort}
        onSort={(property) =>
          go({
            sort: `${property},${params.sort === `${property},desc` ? "asc" : "desc"}`,
          })
        }
        loading={list.isPending}
        error={list.error ?? undefined}
        onRetry={() => void list.refetch()}
        empty={
          params.q
            ? "No gift cards found."
            : blocked
              ? "No blocked gift cards."
              : "No gift cards yet."
        }
      />
      {cards && cards.length > 0 ? (
        <Pager
          page={list.data?.data.page}
          shown={cards.length}
          noun="gift cards"
          href={(page) => href({ page })}
        />
      ) : null}
    </Card>
  );
}

/** For an address that names no card. */
export function NoSuchCard() {
  return (
    <Notice tone="info" title="Gift card not found">
      <p>
        <Link href="/admin/gift-cards" className="underline">
          View all gift cards
        </Link>
      </p>
    </Notice>
  );
}

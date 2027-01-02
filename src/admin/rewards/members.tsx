"use client";

import {
  useInfiniteQuery,
  useQueries,
  useQueryClient,
} from "@tanstack/react-query";
import { DownloadIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  exportLoyaltyMembers,
  getGetLoyaltyMemberQueryOptions,
  getListLoyaltyMembersQueryKey,
  listLoyaltyMembers,
} from "@/api/generated/endpoints/loyalty-member-admin-controller/loyalty-member-admin-controller";
import {
  approvePendingLoyaltyAdjustment,
  declinePendingLoyaltyAdjustment,
  useListPendingLoyaltyAdjustments,
} from "@/api/generated/endpoints/loyalty-pending-adjustment-controller/loyalty-pending-adjustment-controller";
import { useListLoyaltyTiers } from "@/api/generated/endpoints/loyalty-tier-controller/loyalty-tier-controller";
import type { Pending } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { FilterSelect, SearchBox } from "@/components/admin/filters";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { useWorksHere } from "../locations";
import { usePromoSetting } from "../promos/use-promo-setting";
import {
  activityWords,
  everyMember,
  exportHolds,
  type MemberFilter,
  type MemberSort,
  memberProblem,
  memberQuery,
  NO_NAME,
  pendingLapses,
  pendingTitle,
  pendingWhy,
  pointsWords,
  sortChoices,
  tierWords,
} from "./member-rules";

const pageSize = 25;
const loyaltyKeys = ({ queryKey }: { queryKey: readonly unknown[] }) =>
  typeof queryKey[0] === "string" && queryKey[0].startsWith("/api/v1/loyalty");

/** The rewards members: who holds points, and what waits for an owner. */
export function Members() {
  const { owner, signedIn, ready, timeZone } = usePromoSetting({
    menu: false,
  });
  const [now] = useState(() => new Date());
  const [filter, setFilter] = useState<MemberFilter>(everyMember);
  const query = memberQuery(filter);
  const enabled = ready && signedIn;

  const tiers =
    useListLoyaltyTiers({ size: 50 }, { query: { enabled } }).data?.data
      .content ?? [];
  const pages = useInfiniteQuery({
    queryKey: [...getListLoyaltyMembersQueryKey(query), "pages"],
    queryFn: ({ pageParam, signal }) =>
      listLoyaltyMembers(
        { ...query, size: pageSize, cursor: pageParam },
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.data.nextCursor || undefined,
    enabled,
  });
  const members = pages.data?.pages.flatMap((page) => page.data.members ?? []);

  const [exporting, setExporting] = useState(false);
  const [exportProblem, setExportProblem] = useState<string>();
  async function download() {
    setExporting(true);
    setExportProblem(undefined);
    try {
      const { data: file } = await exportLoyaltyMembers(query);
      const address = URL.createObjectURL(
        new Blob([(file as unknown as string) ?? ""], { type: "text/csv" }),
      );
      const link = document.createElement("a");
      link.href = address;
      link.download = "rewards-members.csv";
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(address);
    } catch (error) {
      setExportProblem(memberProblem(error));
    } finally {
      setExporting(false);
    }
  }

  const filtered =
    Boolean(filter.search.trim()) || Boolean(filter.tier) || filter.withPoints;
  return (
    <PageMain>
      <PageHeader title="Rewards members" sub="Guests who joined the program">
        {owner ? (
          <Button busy={exporting} onClick={() => void download()}>
            <DownloadIcon aria-hidden="true" className="size-[18px]" />
            {exporting ? "Preparing…" : "Export members (CSV)"}
          </Button>
        ) : null}
      </PageHeader>
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link
          href="/admin/promos"
          className="font-semibold underline underline-offset-[3px]"
        >
          Rewards and promos
        </Link>
        <span className="text-mut"> / Members</span>
      </nav>
      {owner ? (
        <p className="text-mut -mt-2 text-[13px]">
          {exportHolds} Each export is recorded in the activity log with who
          made it.
        </p>
      ) : signedIn ? (
        <Notice tone="info" quiet>
          <p>
            As a manager you see only part of each email. Only an owner can
            export members.
          </p>
        </Notice>
      ) : null}
      {exportProblem ? (
        <Notice tone="bad" title="The export did not work">
          <p>{exportProblem}</p>
        </Notice>
      ) : null}

      {owner ? <Waiting timeZone={timeZone} now={now} ready={enabled} /> : null}

      <Card aria-labelledby="members-list">
        <CardHead id="members-list" title="Members" />
        <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
          <SearchBox
            label="Search members"
            placeholder="Name, or a whole email"
            value={filter.search}
            onSearch={(search) => setFilter({ ...filter, search })}
          />
          <FilterSelect
            aria-label="Tier"
            value={filter.tier}
            onChange={(event) =>
              setFilter({ ...filter, tier: event.target.value })
            }
          >
            <option value="">Every tier</option>
            {tiers.map((tier) => (
              <option key={tier.id} value={tier.id}>
                {tier.name}
              </option>
            ))}
            <option value="none">No tier</option>
          </FilterSelect>
          <FilterSelect
            aria-label="Points"
            value={filter.withPoints ? "with" : ""}
            onChange={(event) =>
              setFilter({
                ...filter,
                withPoints: event.target.value === "with",
              })
            }
          >
            <option value="">With or without points</option>
            <option value="with">With points</option>
          </FilterSelect>
          <FilterSelect
            aria-label="Sort by"
            value={filter.sort}
            onChange={(event) =>
              setFilter({ ...filter, sort: event.target.value as MemberSort })
            }
          >
            {sortChoices.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </FilterSelect>
        </div>
        {pages.isError && !members ? (
          <div className="px-4 pb-4">
            <ProblemNotice
              error={pages.error}
              title="The members could not be loaded"
              onRetry={() => pages.refetch()}
            />
          </div>
        ) : !members ? (
          <p className="text-mut px-4 pb-4" aria-busy>
            Loading the members…
          </p>
        ) : members.length === 0 ? (
          <p className="text-ink2 px-4 pb-4 text-sm">
            {filtered
              ? "No member matches. An email must be typed whole to be found."
              : "No members yet. Guests join from their account page or at checkout."}
          </p>
        ) : (
          <>
            <ul
              aria-label="Members"
              className="divide-line border-line m-0 list-none divide-y border-t p-0"
            >
              {members.map((member) => (
                <li
                  key={member.userId}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5"
                >
                  <span className="min-w-0 flex-[1_1_240px]">
                    <Link
                      href={`/admin/promos/members/${member.userId}`}
                      className="font-bold underline underline-offset-[3px]"
                    >
                      {member.name || NO_NAME}
                    </Link>
                    {member.email ? (
                      <span className="text-mut [overflow-wrap:anywhere]">
                        {" "}
                        · {member.email}
                      </span>
                    ) : null}
                  </span>
                  <Chip tone={member.tierName ? "info" : "plain"}>
                    {tierWords(member)}
                  </Chip>
                  <span className="font-bold tabular-nums">
                    {pointsWords(member.balance)}
                  </span>
                  {member.pointsOwed ? (
                    <span className="text-mut text-sm tabular-nums">
                      owes {pointsWords(member.pointsOwed)}
                    </span>
                  ) : null}
                  <span className="text-mut min-w-[150px] text-sm">
                    {activityWords(member, timeZone, now)}
                  </span>
                </li>
              ))}
            </ul>
            {pages.hasNextPage ? (
              <p className="border-line border-t px-4 py-3">
                <Button
                  small
                  busy={pages.isFetchingNextPage}
                  onClick={() => void pages.fetchNextPage()}
                >
                  {pages.isFetchingNextPage ? "Loading…" : "Show more members"}
                </Button>
              </p>
            ) : null}
            {pages.isError ? (
              <div className="px-4 pb-4">
                <ProblemNotice
                  error={pages.error}
                  onRetry={() => pages.fetchNextPage()}
                />
              </div>
            ) : null}
          </>
        )}
      </Card>
    </PageMain>
  );
}

/** Adjustments a manager asked for that only an owner can let through. */
function Waiting({
  timeZone,
  now,
  ready,
}: {
  timeZone: string;
  now: Date;
  ready: boolean;
}) {
  const queries = useQueryClient();
  const worksHere = useWorksHere();
  const list = useListPendingLoyaltyAdjustments(undefined, {
    query: { enabled: ready && worksHere },
  });
  const waiting = (list.data?.data ?? []).filter(
    (one) => !one.status || one.status === "PENDING",
  );
  // A waiting adjustment names its member only by id.
  const ids = [...new Set(waiting.map((one) => one.userId ?? ""))].filter(
    Boolean,
  );
  const people = useQueries({
    queries: ids.map((id) => getGetLoyaltyMemberQueryOptions(id)),
  });
  const nameOf = (id: string | undefined) =>
    people[ids.indexOf(id ?? "")]?.data?.data.name || undefined;

  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [said, setSaid] = useState<string>();

  async function decide(one: Pending, approve: boolean) {
    setBusy(one.id);
    setProblem(undefined);
    setSaid(undefined);
    const who = nameOf(one.userId) ?? "the member";
    try {
      if (approve) await approvePendingLoyaltyAdjustment(one.id ?? "");
      else await declinePendingLoyaltyAdjustment(one.id ?? "");
      setSaid(
        approve
          ? `Approved. ${who}’s balance has changed, and they can read the reason in their points history.`
          : `Declined. ${who}’s balance stays as it was.`,
      );
    } catch (error) {
      setProblem(memberProblem(error));
    } finally {
      await queries.invalidateQueries({ predicate: loyaltyKeys });
      setBusy(undefined);
    }
  }

  if (list.error)
    return (
      <ProblemNotice
        error={list.error}
        title="What waits for an owner could not be loaded"
        onRetry={() => list.refetch()}
      />
    );
  if (waiting.length === 0 && !said && !problem) return null;
  return (
    <Card aria-labelledby="members-waiting">
      <CardHead
        id="members-waiting"
        title="Waiting for an owner"
        sub="Points a manager asked to add or take, over what a manager may do alone. Nothing changes until you decide."
      />
      <div className="grid gap-3 px-4 pb-4">
        {said ? (
          <Notice tone="ok">
            <p>{said}</p>
          </Notice>
        ) : null}
        {problem ? (
          <Notice tone="bad" title="That did not work">
            <p>{problem}</p>
          </Notice>
        ) : null}
        {waiting.length === 0 ? (
          <p className="text-mut text-sm">Nothing else is waiting.</p>
        ) : (
          <ul className="m-0 grid list-none gap-2.5 p-0">
            {waiting.map((one) => {
              const name = nameOf(one.userId);
              return (
                <li
                  key={one.id}
                  className="border-line flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border p-3.5"
                >
                  <div className="min-w-0 flex-[1_1_320px]">
                    <p className="font-bold">
                      <Link
                        href={`/admin/promos/members/${one.userId}`}
                        className="underline underline-offset-[3px]"
                      >
                        {pendingTitle(one, name)}
                      </Link>
                    </p>
                    <p className="text-mut text-sm">
                      {pendingWhy(one, timeZone, now)}
                    </p>
                    <p className="text-sm [overflow-wrap:anywhere]">
                      Guest reads: “{one.reason}”
                      {one.internalNote ? ` · Note: ${one.internalNote}` : ""}
                    </p>
                    <p className="text-mut text-[13px]">
                      {pendingLapses(one, timeZone, now)}
                    </p>
                  </div>
                  <span className="flex gap-2">
                    <Button
                      disabled={busy !== undefined}
                      onClick={() => void decide(one, false)}
                    >
                      Decline
                      <span className="sr-only">
                        : {pendingTitle(one, name)}
                      </span>
                    </Button>
                    <Button
                      variant="primary"
                      busy={busy === one.id}
                      disabled={busy !== undefined}
                      onClick={() => void decide(one, true)}
                    >
                      Approve
                      <span className="sr-only">
                        : {pendingTitle(one, name)}
                      </span>
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

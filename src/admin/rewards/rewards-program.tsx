"use client";

import { useQueryClient } from "@tanstack/react-query";
import { GiftIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  archiveLoyaltyReward,
  restoreLoyaltyReward,
  useListLoyaltyRewards,
} from "@/api/generated/endpoints/loyalty-reward-controller/loyalty-reward-controller";
import {
  useGetLoyaltySettings,
  useGetLoyaltyStats,
} from "@/api/generated/endpoints/loyalty-settings-controller/loyalty-settings-controller";
import {
  archiveLoyaltyTier,
  createLoyaltyTier,
  updateLoyaltyTier,
  useListLoyaltyTiers,
} from "@/api/generated/endpoints/loyalty-tier-controller/loyalty-tier-controller";
import type { RewardResponse, TierResponse } from "@/api/generated/model";
import {
  Button,
  buttonClass,
  LinkButton,
  linkClass,
} from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Check, Field, Input, Textarea } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { StatBand } from "@/components/admin/stat-band";
import { formatMoney } from "@/lib/money";
import { versionTag } from "../menu/menu-rules";
import { Campaigns } from "./campaigns";
import {
  checkTier,
  memberWords,
  monthSoFar,
  programTiles,
  type RewardWords,
  rewardGives,
  rewardProblem,
  rewardStatusWords,
  type TierErrors,
  type TierForm,
  tierExample,
  tierFormOf,
  tierReach,
} from "./reward-rules";

const refreshKey = ({ queryKey }: { queryKey: readonly unknown[] }) =>
  typeof queryKey[0] === "string" && queryKey[0].startsWith("/api/v1/loyalty");

/**
 * The rewards program on "Rewards and promos": its numbers, its rules, the
 * rewards guests can claim and the tiers. Managers read it; owners change it.
 */
export function RewardsProgram({
  owner,
  ready,
  timeZone,
  currency,
  itemName,
  locationName,
  children,
}: {
  /** What stands between the numbers and the program: the promo codes. */
  children?: ReactNode;
  owner: boolean;
  ready: boolean;
  timeZone: string;
  currency: string | undefined;
  itemName: (id: string) => string | undefined;
  locationName: (id: string) => string | undefined;
}) {
  const queries = useQueryClient();
  const refresh = () => queries.invalidateQueries({ predicate: refreshKey });
  const [now] = useState(() => new Date());

  const read = useGetLoyaltySettings({
    query: { enabled: ready, retry: false },
  });
  const settings = read.data?.data;
  const stats = useGetLoyaltyStats(monthSoFar(now, timeZone), {
    query: { enabled: ready && Boolean(settings), retry: false },
  }).data?.data;

  const [archived, setArchived] = useState(false);
  const rewardList = useListLoyaltyRewards(
    { size: 50, ...(archived ? { status: ["ARCHIVED" as const] } : {}) },
    { query: { enabled: ready && Boolean(settings) } },
  );
  const rewards = rewardList.data?.data.content;
  const tierList = useListLoyaltyTiers(
    { size: 50 },
    { query: { enabled: ready && Boolean(settings) } },
  );
  const tiers = tierList.data?.data.content ?? [];

  const words: RewardWords = {
    currency,
    timeZone,
    itemName,
    locationName,
    tierName: (id) => tiers.find((tier) => tier.id === id)?.name,
  };

  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [said, setSaid] = useState("");
  const [asking, setAsking] = useState<
    | { kind: "reward"; reward: RewardResponse }
    | { kind: "tier"; tier: TierResponse }
  >();
  const [askError, setAskError] = useState<string>();
  const [editing, setEditing] = useState<{ tier?: TierResponse }>();

  async function archiveAsked() {
    if (!asking) return;
    const id =
      (asking.kind === "reward" ? asking.reward.id : asking.tier.id) ?? "";
    setBusy(id);
    setAskError(undefined);
    try {
      if (asking.kind === "reward") {
        await archiveLoyaltyReward(id, ifMatch(versionTag(asking.reward)));
        setSaid(
          `${asking.reward.name} is archived. Guests can no longer claim it.`,
        );
      } else {
        await archiveLoyaltyTier(id, ifMatch(versionTag(asking.tier)));
        setSaid(`${asking.tier.name} is archived.`);
      }
      setAsking(undefined);
    } catch (error) {
      setAskError(rewardProblem(error));
    } finally {
      await refresh();
      setBusy(undefined);
    }
  }

  async function bringBack(reward: RewardResponse) {
    setBusy(reward.id);
    setProblem(undefined);
    try {
      await restoreLoyaltyReward(reward.id ?? "", ifMatch(versionTag(reward)));
      setSaid(`${reward.name} is back among the rewards.`);
    } catch (error) {
      setProblem(rewardProblem(error));
    } finally {
      await refresh();
      setBusy(undefined);
    }
  }

  if (read.error)
    return (
      <>
        {null}
        {children}
        <Card className="p-4">
          <ProblemNotice
            error={read.error}
            title="The rewards program could not be loaded"
            onRetry={() => read.refetch()}
          />
        </Card>
      </>
    );
  // At the same place in each answer, so the codes stay as they are while the
  // program loads.
  if (!settings)
    return (
      <>
        {null}
        {children}
      </>
    );

  const number = (value: number | undefined) =>
    (value ?? 0).toLocaleString("en-US");
  return (
    <>
      {stats ? (
        <StatBand
          label="The rewards program this month"
          stats={[
            {
              label: "Members with points",
              value: number(stats.membersWithPoints),
              note: `${number(stats.activeMembers)} earned or spent points this month`,
            },
            {
              label: "Points guests hold",
              value: number(stats.outstandingPoints),
              note:
                stats.outstandingValue && currency
                  ? `worth ${formatMoney({ amount: stats.outstandingValue, currency })} if all were spent`
                  : undefined,
            },
            {
              label: "Points earned",
              value: number(stats.issued),
              note: "this month",
            },
            {
              label: "Points spent",
              value: number(stats.redeemed),
              note: "this month",
            },
          ]}
        />
      ) : null}
      {children}

      <Card aria-labelledby="rewards-program">
        <CardHead
          id="rewards-program"
          title="Rewards program"
          sub={
            settings.locationIds?.length
              ? `Runs at ${settings.locationIds
                  .map((id) => locationName(id) ?? "one location")
                  .join(" and ")}.`
              : "Runs at every location."
          }
        >
          <span className="flex flex-none items-center gap-3">
            <Chip tone={settings.enabled ? "ok" : "warn"}>
              {settings.enabled ? "On" : "Off"}
            </Chip>
            <Link
              href="/admin/promos/members"
              className={buttonClass("outline", true)}
            >
              Members
            </Link>
            {owner ? (
              <Link
                href="/admin/promos/program"
                className={buttonClass("outline", true)}
              >
                Edit program
              </Link>
            ) : null}
          </span>
        </CardHead>
        <div className="grid gap-4 px-4 pb-4">
          {settings.enabled ? null : (
            <Notice tone="warn" quiet>
              <p>
                The program is off: guests do not earn points and cannot spend
                them. Members keep the points they have.
              </p>
            </Notice>
          )}
          <p aria-live="polite" className="sr-only">
            {said}
          </p>
          {problem ? (
            <Notice tone="bad" title="That did not work">
              <p>{problem}</p>
            </Notice>
          ) : null}
          <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(170px,100%),1fr))] gap-2.5">
            {programTiles(settings, currency).map((tile) => (
              <div key={tile.label} className="bg-soft rounded-md px-3.5 py-3">
                <dt className="text-mut text-xs font-bold tracking-[0.1em] uppercase">
                  {tile.label}
                </dt>
                <dd className="m-0">
                  <span className="block text-xl font-extrabold">
                    {tile.value}
                  </span>
                  <span className="text-mut text-sm">{tile.note}</span>
                </dd>
              </div>
            ))}
          </dl>

          <section aria-labelledby="program-rewards" className="grid gap-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="program-rewards" className="text-[15px] font-bold">
                {archived ? "Archived rewards" : "Rewards guests can claim"}
              </h3>
              <span className="flex flex-wrap items-center gap-4">
                <LinkButton onClick={() => setArchived(!archived)}>
                  {archived ? "Show current rewards" : "Show archived rewards"}
                </LinkButton>
                {owner && !archived ? (
                  <Link
                    href="/admin/promos/rewards/new"
                    className={buttonClass("outline", true)}
                  >
                    <PlusIcon aria-hidden="true" className="size-4" />
                    Add reward
                  </Link>
                ) : null}
              </span>
            </div>
            {rewardList.error ? (
              <ProblemNotice
                error={rewardList.error}
                onRetry={() => rewardList.refetch()}
              />
            ) : !rewards ? (
              <p className="text-mut text-sm">Loading the rewards…</p>
            ) : rewards.length === 0 ? (
              <p className="text-mut text-sm">
                {archived
                  ? "No reward is archived."
                  : "No rewards yet. Without one, members spend points only at checkout."}
              </p>
            ) : (
              <ul className="divide-line border-line m-0 list-none divide-y border-t p-0">
                {rewards.map((reward) => (
                  <li
                    key={reward.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2"
                  >
                    <GiftIcon
                      aria-hidden="true"
                      className="text-acc size-[18px] flex-none"
                    />
                    <span className="min-w-0 flex-[1_1_200px]">
                      <span className="block font-bold">{reward.name}</span>
                      <span className="text-mut block text-sm first-letter:uppercase">
                        {rewardGives(
                          { ...reward, type: reward.type ?? "AMOUNT_OFF" },
                          words,
                        )}
                      </span>
                    </span>
                    <span className="text-mut tabular-nums">
                      {number(reward.pointsCost)} points
                    </span>
                    <span className="tabular-nums">
                      {number(reward.redemptionCount)} claimed
                    </span>
                    {reward.status && reward.status !== "ACTIVE" ? (
                      <Chip
                        tone={reward.status === "ARCHIVED" ? "plain" : "warn"}
                      >
                        {rewardStatusWords[reward.status]}
                      </Chip>
                    ) : null}
                    {owner ? (
                      <span className="flex gap-4">
                        {archived ? (
                          <LinkButton
                            disabled={busy !== undefined}
                            onClick={() => bringBack(reward)}
                          >
                            Bring back
                            <span className="sr-only"> {reward.name}</span>
                          </LinkButton>
                        ) : (
                          <>
                            <Link
                              href={`/admin/promos/rewards/${reward.id}`}
                              className={linkClass}
                            >
                              Edit
                              <span className="sr-only"> {reward.name}</span>
                            </Link>
                            <LinkButton
                              disabled={busy !== undefined}
                              onClick={() => {
                                setAskError(undefined);
                                setAsking({ kind: "reward", reward });
                              }}
                            >
                              Archive
                              <span className="sr-only"> {reward.name}</span>
                            </LinkButton>
                          </>
                        )}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="program-tiers" className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="program-tiers" className="text-[15px] font-bold">
                Tiers
              </h3>
              {owner ? (
                <Button small onClick={() => setEditing({})}>
                  <PlusIcon aria-hidden="true" className="size-4" />
                  Add tier
                </Button>
              ) : null}
            </div>
            {settings.tiersEnabled ? null : (
              <p className="text-mut text-sm">
                Tiers are switched off in the program, so these do not apply
                yet.
              </p>
            )}
            {tiers.length === 0 ? (
              <p className="text-mut text-sm">
                No tiers. Every member earns the same.
              </p>
            ) : (
              <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-2.5 p-0">
                {tiers.map((tier) => (
                  <li
                    key={tier.id}
                    className="border-line grid content-start gap-1 rounded-md border p-3.5"
                  >
                    <p className="flex items-baseline justify-between gap-2">
                      <span className="text-base font-bold">{tier.name}</span>
                      <span className="text-sm font-bold">
                        {memberWords(tier.memberCount)}
                      </span>
                    </p>
                    <p className="text-mut text-sm">
                      {tierReach(
                        tier.minPoints ?? 0,
                        settings.tierWindowMonths,
                      )}
                      {Number(tier.earnMultiplier ?? 1) > 1
                        ? ` · earns ${Number(tier.earnMultiplier)}× points`
                        : ""}
                    </p>
                    {tier.benefits ? (
                      <p className="text-sm font-bold">{tier.benefits}</p>
                    ) : null}
                    {tier.active === false ? (
                      <p className="text-mut text-sm">
                        Switched off: members cannot reach it.
                      </p>
                    ) : null}
                    {owner ? (
                      <p className="flex gap-4">
                        <LinkButton onClick={() => setEditing({ tier })}>
                          Edit<span className="sr-only"> {tier.name}</span>
                        </LinkButton>
                        <LinkButton
                          disabled={busy !== undefined}
                          onClick={() => {
                            setAskError(undefined);
                            setAsking({ kind: "tier", tier });
                          }}
                        >
                          Archive<span className="sr-only"> {tier.name}</span>
                        </LinkButton>
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </Card>

      <Campaigns owner={owner} ready={ready} words={words} />

      <ConfirmDialog
        open={asking !== undefined}
        title={
          asking?.kind === "reward"
            ? `Archive ${asking.reward.name}?`
            : `Archive the ${asking?.tier.name} tier?`
        }
        action={asking?.kind === "reward" ? "Archive reward" : "Archive tier"}
        busyAction="Archiving…"
        busy={busy !== undefined}
        onConfirm={() => void archiveAsked()}
        onClose={() => setAsking(undefined)}
      >
        {asking?.kind === "reward" ? (
          <p>
            Guests can no longer claim it. Rewards already claimed stay as they
            are. You can bring it back from “Show archived rewards”.
          </p>
        ) : (
          <p>
            Members stop reaching this tier, and{" "}
            {memberWords(asking?.tier.memberCount) || "its members"} fall to the
            tier below. A tier cannot be brought back: you would have to add it
            again.
          </p>
        )}
        {askError ? (
          <Notice tone="bad" title="It was not archived" className="mt-3">
            <p>{askError}</p>
          </Notice>
        ) : null}
      </ConfirmDialog>

      {editing ? (
        <TierDialog
          key={editing.tier?.id ?? "new"}
          tier={editing.tier}
          windowMonths={settings.tierWindowMonths}
          rules={
            settings.pointsPerDollar
              ? {
                  pointsPerDollar: settings.pointsPerDollar,
                  pointsDiscountEnabled:
                    settings.pointsDiscountEnabled ?? false,
                  redeemPoints: settings.redeemPoints ?? 1,
                  redeemValue: settings.redeemValue ?? "0",
                  minRedeemPoints: settings.minRedeemPoints ?? 1,
                  maxRedeemPercent: settings.maxRedeemPercent ?? 100,
                }
              : undefined
          }
          currency={currency}
          onClose={() => setEditing(undefined)}
          onSaved={async (name) => {
            setEditing(undefined);
            setSaid(`${name} is saved.`);
            await refresh();
          }}
        />
      ) : null}
    </>
  );
}

/** Add or change one tier. */
function TierDialog({
  tier,
  windowMonths,
  rules,
  currency,
  onClose,
  onSaved,
}: {
  tier: TierResponse | undefined;
  windowMonths: number | undefined;
  rules: Parameters<typeof tierExample>[1];
  currency: string | undefined;
  onClose: () => void;
  onSaved: (name: string) => Promise<void>;
}) {
  const [form, setForm] = useState<TierForm>(() => tierFormOf(tier));
  const [errors, setErrors] = useState<TierErrors>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const set = <K extends keyof TierForm>(field: K, value: TierForm[K]) =>
    setForm({ ...form, [field]: value });
  const checked = checkTier(form);

  async function save() {
    setErrors(checked.errors);
    setProblem(undefined);
    if (!checked.request) return;
    setBusy(true);
    try {
      if (tier)
        await updateLoyaltyTier(
          tier.id ?? "",
          checked.request,
          ifMatch(versionTag(tier)),
        );
      else await createLoyaltyTier(checked.request);
      await onSaved(checked.request.name);
    } catch (error) {
      setProblem(rewardProblem(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      title={tier ? `Edit the ${tier.name} tier` : "Add a tier"}
      action="Save tier"
      busyAction="Saving…"
      variant="primary"
      busy={busy}
      onConfirm={() => void save()}
      onClose={onClose}
      fields={
        <div className="grid gap-4">
          <Field label="Name" error={errors.name}>
            {(props) => (
              <Input
                {...props}
                value={form.name}
                maxLength={50}
                onChange={(event) => set("name", event.target.value)}
              />
            )}
          </Field>
          <Field
            label="Points that reach it"
            hint={
              windowMonths
                ? `Earned in the last ${windowMonths} months.`
                : "Earned in all."
            }
            error={errors.minPoints}
          >
            {(props) => (
              <Input
                {...props}
                inputMode="numeric"
                value={form.minPoints}
                onChange={(event) => set("minPoints", event.target.value)}
              />
            )}
          </Field>
          <Field
            label="Points earned are multiplied by"
            hint="From 1 to 10. 1 earns the same as every member."
            error={errors.earnMultiplier}
          >
            {(props) => (
              <Input
                {...props}
                inputMode="decimal"
                value={form.earnMultiplier}
                onChange={(event) => set("earnMultiplier", event.target.value)}
              />
            )}
          </Field>
          <Field label="What members are told they get" error={errors.benefits}>
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                maxLength={1000}
                value={form.benefits}
                onChange={(event) => set("benefits", event.target.value)}
              />
            )}
          </Field>
          <Check
            label="Members can reach this tier"
            checked={form.active}
            onChange={(event) => set("active", event.target.checked)}
          />
          {checked.request ? (
            <p className="bg-soft rounded-md px-3 py-2.5 text-sm">
              {tierExample(checked.request, rules, windowMonths, currency)}
              {tier?.memberCount !== undefined
                ? ` ${memberWords(tier.memberCount)} ${tier.memberCount === 1 ? "is" : "are"} ${tier.name} now.`
                : ""}
            </p>
          ) : null}
          {problem ? (
            <Notice tone="bad" title="The tier was not saved">
              <p>{problem}</p>
            </Notice>
          ) : null}
        </div>
      }
    >
      <p>
        A tier is a level members reach by earning points. It can earn them more
        points on every order.
      </p>
    </ConfirmDialog>
  );
}

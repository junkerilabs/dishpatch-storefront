"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getMyLoyalty,
  joinLoyalty,
  leaveLoyalty,
  listMyLoyaltyRewards,
  listMyLoyaltyTransactions,
} from "@/api/generated/endpoints/loyalty-member-controller/loyalty-member-controller";
import type {
  HistoryEntry,
  MemberRewardResponse,
  MemberView,
} from "@/api/generated/model";
import {
  accountCard,
  accountHeading,
  accountLink,
  accountPrimary,
  Said,
} from "./account-frame";
import { accountProblem } from "./account-problems";
import { Birthday } from "./birthday";
import {
  dateWords,
  historyLine,
  pointsWords,
  rewardGives,
  rewardMissing,
  signed,
  usableValue,
} from "./rewards-rules";

export type RewardsProps = {
  restaurant: string;
  /** How the program works, in the restaurant's own figures. */
  lines: string[];
  currency?: string;
  locationId?: string;
  timeZone?: string;
};

const note = "m-0 text-[14px] text-quiet";
type Outcome = { ok: boolean; text: string } | undefined;

function Standing({
  member,
  restaurant,
  currency,
  timeZone,
}: {
  member: MemberView;
  restaurant: string;
  currency?: string;
  timeZone?: string;
}) {
  const { usable, tooFew } = usableValue(member, currency);
  const next = member.nextTier;
  return (
    <section aria-labelledby="rewards-standing" className={accountCard}>
      <h2 id="rewards-standing" className={accountHeading}>
        {restaurant} rewards
      </h2>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-bold text-[26px]">
          {pointsWords(member.balance)}
        </span>
        {usable && (
          <span className="font-bold text-[14px]">
            Up to {usable} off an order now
          </span>
        )}
        {tooFew && (
          <span className="text-[14px] text-quiet">
            Not enough yet to take money off an order
          </span>
        )}
      </div>
      {member.tier?.name && (
        <p className="m-0">
          <span className="font-bold">{member.tier.name} member</span>
          {member.tier.benefits && (
            <span className="text-quiet"> · {member.tier.benefits}</span>
          )}
        </p>
      )}
      {next?.name && next.pointsNeeded !== undefined && (
        <div className="grid gap-1.5">
          <progress
            className="sf-progress h-2 w-full"
            value={member.qualifyingPoints ?? 0}
            max={next.minPoints ?? 0}
            aria-label={`Progress to ${next.name}`}
          />
          <p className={note}>
            {pointsWords(next.pointsNeeded)} to go for {next.name}
          </p>
        </div>
      )}
      {(member.pointsOwed ?? 0) > 0 && (
        <p className={note}>
          You owe {pointsWords(member.pointsOwed)}: a refund took back points
          you had already used. New points go to this first.
        </p>
      )}
      {member.expiresAt && (member.balance ?? 0) > 0 && (
        <p className={note}>
          Without a new order, your points expire on{" "}
          {dateWords(member.expiresAt, timeZone)}.
        </p>
      )}
    </section>
  );
}

function RewardList({
  rewards,
  currency,
}: {
  rewards: MemberRewardResponse[];
  currency?: string;
}) {
  return (
    <section aria-labelledby="rewards-list" className={accountCard}>
      <h2 id="rewards-list" className={accountHeading}>
        Rewards
      </h2>
      {rewards.length === 0 ? (
        <p className="m-0 text-quiet">There are no rewards to claim yet.</p>
      ) : (
        <ul className="m-0 grid list-none p-0">
          {rewards.map((reward) => {
            const missing = rewardMissing(reward, currency);
            return (
              <li
                key={reward.id}
                data-reward
                className="grid grid-cols-[1fr_auto] items-start gap-x-4 border-line border-b py-3.5 first:pt-0"
              >
                <div className="grid min-w-0 gap-0.5 [overflow-wrap:anywhere]">
                  <span className="font-bold">{reward.name}</span>
                  <span className="text-[15px] text-quiet">
                    {reward.description ?? rewardGives(reward, currency)}
                  </span>
                  {reward.limitedToSomeLocations && (
                    <span className={note}>At some locations only</span>
                  )}
                </div>
                <div className="grid max-w-[11rem] justify-items-end gap-0.5 text-right">
                  <span className="font-bold">
                    {pointsWords(reward.pointsCost)}
                  </span>
                  <span
                    className={`text-[14px] ${missing ? "text-quiet" : "font-bold text-brand"}`}
                  >
                    {missing ?? "Ready to use at checkout"}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function History({ timeZone }: { timeZone?: string }) {
  const [rows, setRows] = useState<HistoryEntry[]>();
  const [cursor, setCursor] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const read = useCallback(async (from?: string) => {
    setBusy(true);
    setProblem(undefined);
    try {
      const { data } = await listMyLoyaltyTransactions({
        size: 10,
        cursor: from,
      });
      setRows((before) => [
        ...(from ? (before ?? []) : []),
        ...(data.transactions ?? []),
      ]);
      setCursor(data.nextCursor);
    } catch (error) {
      setProblem(accountProblem(error));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void read();
  }, [read]);

  return (
    <section
      id="points-history"
      aria-labelledby="rewards-history"
      className={accountCard}
    >
      <h2 id="rewards-history" className={accountHeading}>
        Points history
      </h2>
      {rows?.length === 0 && (
        <p className="m-0 text-quiet">
          Nothing yet. Points show here after your first order.
        </p>
      )}
      {rows && rows.length > 0 && (
        <ul className="m-0 grid list-none p-0">
          {rows.map((row) => (
            <li
              key={row.id}
              data-points
              className="flex items-start justify-between gap-4 border-line border-b py-3 first:pt-0"
            >
              <div className="grid min-w-0 gap-0.5 [overflow-wrap:anywhere]">
                <span className="font-semibold">{historyLine(row)}</span>
                <span className={note}>
                  {dateWords(row.createdAt, timeZone)}
                </span>
              </div>
              <div className="grid shrink-0 justify-items-end gap-0.5">
                <span className="font-bold">{signed(row.points)}</span>
                {row.balanceAfter !== undefined && (
                  <span className={note}>
                    Balance {pointsWords(row.balanceAfter)}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Said text={problem} />
      {(cursor || problem) && (
        <button
          type="button"
          disabled={busy}
          className={`${accountLink} justify-self-start`}
          onClick={() => void read(rows ? cursor : undefined)}
        >
          {busy ? "Reading…" : problem ? "Try again" : "Show older points"}
        </button>
      )}
    </section>
  );
}

/**
 * The customer's side of the rewards program: joining and leaving, their
 * points and tier, rewards, history and birthday. Every figure is the
 * backend's, shown as it came.
 */
export function Rewards({
  restaurant,
  lines,
  currency,
  locationId,
  timeZone,
}: RewardsProps) {
  const [member, setMember] = useState<MemberView>();
  const [rewards, setRewards] = useState<MemberRewardResponse[]>([]);
  const [unread, setUnread] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const [leaving, setLeaving] = useState(false);

  const read = useCallback(async () => {
    setUnread(undefined);
    try {
      const [standing, catalog] = await Promise.all([
        getMyLoyalty(),
        listMyLoyaltyRewards({ locationId }),
      ]);
      setMember(standing.data);
      setRewards(catalog.data.rewards ?? []);
    } catch (error) {
      setUnread(accountProblem(error));
    }
  }, [locationId]);
  useEffect(() => {
    void read();
  }, [read]);

  async function change(work: typeof joinLoyalty, said: string) {
    if (busy) return;
    setBusy(true);
    setOutcome(undefined);
    try {
      const { data } = await work();
      setMember(data);
      setLeaving(false);
      setOutcome({ ok: true, text: said });
      // What can be claimed depends on being a member.
      void listMyLoyaltyRewards({ locationId }).then(
        (catalog) => setRewards(catalog.data.rewards ?? []),
        () => {},
      );
    } catch (error) {
      setOutcome({ ok: false, text: accountProblem(error) });
    } finally {
      setBusy(false);
    }
  }

  if (unread)
    return (
      <div className={accountCard}>
        <Said text={unread} />
        <button
          type="button"
          className={`${accountLink} justify-self-start`}
          onClick={() => void read()}
        >
          Try again
        </button>
      </div>
    );
  if (!member)
    return (
      <p className="m-0 text-quiet" aria-busy>
        Reading your rewards…
      </p>
    );
  if (member.programEnabled === false)
    return (
      <div className={accountCard}>
        <p className="m-0">{restaurant} has no rewards program right now.</p>
      </div>
    );

  if (member.status !== "JOINED")
    return (
      <section aria-labelledby="rewards-join" className={accountCard}>
        <h2 id="rewards-join" className={accountHeading}>
          {restaurant} rewards
        </h2>
        {member.status === "LEFT" && (
          <p className="m-0">
            You left the program
            {member.leftAt ? ` on ${dateWords(member.leftAt, timeZone)}` : ""}.
            Your {pointsWords(member.balance)} and history are kept, and you
            earn and use points again once you rejoin.
          </p>
        )}
        {lines.length > 0 && (
          <ul className="m-0 grid gap-1 pl-5">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        <Said ok={outcome?.ok} text={outcome?.text} />
        <button
          type="button"
          disabled={busy}
          className={`${accountPrimary} justify-self-start`}
          onClick={() => void change(joinLoyalty, "You are a member. Welcome.")}
        >
          {busy
            ? "Joining…"
            : member.status === "LEFT"
              ? "Join again"
              : "Join rewards"}
        </button>
      </section>
    );

  return (
    <>
      {outcome?.ok && (
        <div className="col-span-full">
          <Said ok text={outcome.text} />
        </div>
      )}
      <Standing
        member={member}
        restaurant={restaurant}
        currency={currency}
        timeZone={timeZone}
      />
      <RewardList rewards={rewards} currency={currency} />
      <History timeZone={timeZone} />
      <Birthday member={member} onSaved={setMember} />
      <section aria-labelledby="rewards-leave" className={accountCard}>
        <h2 id="rewards-leave" className={accountHeading}>
          Leave the program
        </h2>
        <p className={note}>
          Your points and history are kept, but you earn and use nothing until
          you join again.
        </p>
        {outcome && !outcome.ok && <Said text={outcome.text} />}
        {leaving ? (
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              disabled={busy}
              className={accountPrimary}
              onClick={() =>
                void change(leaveLoyalty, "You have left the program.")
              }
            >
              {busy ? "Leaving…" : "Yes, leave the program"}
            </button>
            <button
              type="button"
              className={accountLink}
              onClick={() => setLeaving(false)}
            >
              Stay a member
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={`${accountLink} justify-self-start`}
            onClick={() => {
              setOutcome(undefined);
              setLeaving(true);
            }}
          >
            Leave rewards
          </button>
        )}
      </section>
    </>
  );
}

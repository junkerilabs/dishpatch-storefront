"use client";

import { Star } from "lucide-react";
import { useEffect, useId, useState } from "react";
import {
  getMyLoyalty,
  listMyLoyaltyRewards,
} from "@/api/generated/endpoints/loyalty-member-controller/loyalty-member-controller";
import { getLoyaltyProgram } from "@/api/generated/endpoints/loyalty-program-controller/loyalty-program-controller";
import type {
  MemberRewardResponse,
  MemberView,
  ProgramResponse,
} from "@/api/generated/model";
import { formatMoney } from "@/lib/money";
import {
  count,
  pointsWords,
  rewardGives,
  rewardMissing,
  usableValue,
} from "@/storefront/account/rewards-rules";
import {
  coChoice,
  coError,
  coInput,
  coLabel,
  coRadio,
  coStrip,
} from "./checkout-frame";

/** What a member spends on this order: one reward, or points, never both. */
export type LoyaltyChoice = { rewardId?: string; redeemPoints?: number };

type Loaded = {
  member: MemberView;
  rewards: MemberRewardResponse[];
  program?: ProgramResponse;
};

/**
 * A member's points at checkout. The balance, what it is worth, and which
 * rewards fit this order all come from the backend; what a choice takes off
 * shows in the order's price, which the backend also works out.
 */
export function CheckoutLoyalty({
  locationId,
  currency,
  choice,
  onChoice,
  earns,
  problem,
}: {
  locationId: string | undefined;
  currency: string | undefined;
  choice: LoyaltyChoice;
  onChoice: (choice: LoyaltyChoice) => void;
  /** The points this order earns, from its quote. */
  earns?: number;
  /** Why the backend refused the choice, in words. */
  problem?: string;
}) {
  const id = useId();
  const [loaded, setLoaded] = useState<Loaded>();
  const [points, setPoints] = useState("");

  // Read again when the backend refuses the choice: the points it was made
  // with may be spent by now.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a refusal starts it
  useEffect(() => {
    let live = true;
    Promise.all([
      getMyLoyalty(),
      listMyLoyaltyRewards(locationId ? { locationId } : undefined),
      // How points turn into money off. Without it only rewards are offered.
      getLoyaltyProgram().catch(() => undefined),
    ])
      .then(([member, rewards, program]) => {
        if (live)
          setLoaded({
            member: member.data,
            rewards: rewards.data.rewards ?? [],
            program: program?.data,
          });
      })
      // Rewards are an extra: checkout goes on without them.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [locationId, problem]);

  if (!loaded) return null;
  const { member, rewards, program } = loaded;
  if (!member.programEnabled || member.status !== "JOINED") return null;
  const balance = member.balance ?? 0;
  const { usable } = usableValue(member, currency);
  const block = program?.redeemPoints ?? 0;
  const least = Math.max(program?.minRedeemPoints ?? 0, block);
  const canUsePoints =
    program?.pointsDiscountEnabled === true && block > 0 && balance >= least;
  const typed = Number(points);
  const typedOk =
    /^\d{1,8}$/.test(points) &&
    typed >= least &&
    typed <= balance &&
    typed % block === 0;
  const blockWorth = formatMoney({ amount: program?.redeemValue, currency });

  return (
    <section aria-labelledby={`${id}-h`} className="grid gap-2.5">
      <p id={`${id}-h`} className={`m-0 flex items-center gap-3 ${coStrip}`}>
        <Star size={18} aria-hidden="true" className="shrink-0 text-brand" />
        <span>
          <b>{pointsWords(balance)}</b>
          {usable ? ` · up to ${usable} off now` : ""}
          {earns ? `. This order earns ${count(earns)}.` : ""}
        </span>
      </p>
      {rewards.length > 0 && (
        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="pb-1.5 font-bold text-[14px]">Use a reward</legend>
          <label className={coChoice}>
            <input
              type="radio"
              name={`${id}-reward`}
              className={coRadio}
              checked={!choice.rewardId}
              onChange={() => onChoice({})}
            />
            <b>No reward</b>
          </label>
          {rewards.map((reward) => {
            const missing = rewardMissing(reward, currency);
            const gives = rewardGives(reward, currency);
            return (
              <label
                key={reward.id}
                className={`${coChoice} ${missing ? "cursor-not-allowed opacity-70" : ""}`}
              >
                <input
                  type="radio"
                  name={`${id}-reward`}
                  className={coRadio}
                  disabled={Boolean(missing) || !reward.id}
                  checked={choice.rewardId === reward.id}
                  onChange={() => {
                    setPoints("");
                    onChoice({ rewardId: reward.id });
                  }}
                />
                <span className="grid">
                  <b>{reward.name}</b>
                  <span className="text-[14px] text-quiet">
                    {[
                      gives,
                      reward.pointsCost !== undefined
                        ? pointsWords(reward.pointsCost)
                        : undefined,
                      missing,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
      {canUsePoints && (
        <div className="grid gap-1.5">
          <label className={coLabel} htmlFor={`${id}-points`}>
            Or use points
          </label>
          <div className="flex gap-2">
            <input
              id={`${id}-points`}
              className={`${coInput} min-w-0 flex-1`}
              inputMode="numeric"
              autoComplete="off"
              placeholder={`${least}`}
              aria-describedby={`${id}-points-how`}
              value={points}
              onChange={(event) => setPoints(event.target.value.trim())}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (typedOk) onChoice({ redeemPoints: typed });
              }}
            />
            <button
              type="button"
              className="sf-btn sf-btn-o cursor-pointer"
              disabled={!typedOk}
              onClick={() => onChoice({ redeemPoints: typed })}
            >
              Use points
            </button>
            {choice.redeemPoints !== undefined && (
              <button
                type="button"
                className="sf-btn sf-btn-o cursor-pointer"
                onClick={() => {
                  setPoints("");
                  onChoice({});
                }}
              >
                Remove <span className="sr-only">points</span>
              </button>
            )}
          </div>
          <p id={`${id}-points-how`} className="m-0 text-[14px] text-quiet">
            Multiples of {pointsWords(block)}
            {blockWorth ? `, each worth ${blockWorth}` : ""}
            {least > block ? `. Minimum ${pointsWords(least)}` : ""}.
          </p>
        </div>
      )}
      <div role="status" className="empty:hidden">
        {problem ? (
          <p className={coError}>{problem}</p>
        ) : choice.redeemPoints !== undefined ? (
          <p className="m-0 text-[14px]">
            Using {pointsWords(choice.redeemPoints)} on this order.
          </p>
        ) : null}
      </div>
    </section>
  );
}

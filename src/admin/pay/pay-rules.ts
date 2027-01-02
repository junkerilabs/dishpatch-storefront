import type { LaborCostFigures, PayRateResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { typedAmount } from "../promos/promo-rules";

// What people earn by the hour, and what that comes to. Every sum is the
// backend's: an estimate by the hours and the rates, never a payroll run.

/** 0.2841 of the sales is "28.4%". */
export const shareText = (share: string | undefined) =>
  share === undefined
    ? undefined
    : `${(Number(share) * 100).toLocaleString("en-US", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })}%`;

/** Nothing is known of somebody whose hours all have no rate. */
export const costKnown = ({ cost, withoutRateMinutes }: LaborCostFigures) =>
  !withoutRateMinutes || Number(cost) > 0;

export type Standing = "now" | "later" | "before" | "ended";

/** Where each rate stands today. They come with the one that begins last first. */
export function standingOf(
  rates: readonly PayRateResponse[],
  today: string,
): Standing[] {
  const now = rates.findIndex(
    ({ endedAt, startsOn = "" }) => !endedAt && startsOn <= today,
  );
  return rates.map(({ endedAt, startsOn = "" }, index) => {
    if (endedAt) return "ended";
    if (index === now) return "now";
    return startsOn > today ? "later" : "before";
  });
}

export type PayErrors = { amount?: string; startsOn?: string };

/** What stops a rate from being set, or the amount as the backend takes it. */
export function checkRate(
  amount: string,
  startsOn: string,
): { errors: PayErrors; hourlyRate?: string } {
  const typed = typedAmount(amount);
  const errors: PayErrors = {};
  if (!typed || Number(typed) <= 0 || Number(typed) >= 10_000)
    errors.amount = "Enter an amount for an hour, such as 16.50.";
  if (!startsOn) errors.startsOn = "Choose the first day.";
  return { errors, hourlyRate: typed };
}

/** What a refusal about pay means, or nothing when it is another one. */
export function payProblem(error: unknown): string | undefined {
  if (!(error instanceof ApiProblem)) return undefined;
  switch (error.code) {
    case "PAY_NOT_ALLOWED":
      return "Only an owner, or a manager whom an owner allows it, does this.";
    case "STALE_VERSION":
      return "Somebody else changed this person’s pay just now. Look at it again.";
    default:
      return undefined;
  }
}

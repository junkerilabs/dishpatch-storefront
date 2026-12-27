import { cache } from "react";
import { getLoyaltyProgram } from "@/api/generated/endpoints/loyalty-program-controller/loyalty-program-controller";
import type { ProgramResponse } from "@/api/generated/model";
import { formatMoney } from "@/lib/money";
import type { Site } from "@/storefront/sections/types";

const count = (value: string | number) =>
  new Intl.NumberFormat("en-US").format(value as Intl.StringNumericLiteral);
const points = (value: string | number) =>
  `${count(value)} ${count(value) === "1" ? "point" : "points"}`;

/**
 * How the restaurant's rewards work, in its own figures: what an order
 * earns, what points buy, and the joining bonus. Undefined when the program
 * is off, or does not run at this location. Every number is the backend's, shown as it came.
 */
export function rewardLines(
  program: ProgramResponse | undefined,
  currency: string | undefined,
  locationId?: string,
): string[] | undefined {
  if (!program?.enabled) return undefined;
  // A program can be limited to some locations. An empty list is all of them.
  if (
    locationId &&
    program.locationIds?.length &&
    !program.locationIds.includes(locationId)
  )
    return undefined;
  const lines: string[] = [];
  if (program.pointsPerDollar && currency) {
    const one = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(1);
    lines.push(
      `Earn ${points(program.pointsPerDollar)} for every ${one} you spend.`,
    );
  }
  const off = formatMoney({ amount: program.redeemValue, currency });
  if (program.pointsDiscountEnabled && program.redeemPoints && off)
    lines.push(`${points(program.redeemPoints)} take ${off} off an order.`);
  // The bonus is paid with a member's first order that earns points, not on
  // joining, so the line does not promise points at the start.
  if (program.signupBonus)
    lines.push(
      `Join and get a bonus of ${points(program.signupBonus)} with your first order as a member.`,
    );
  return lines;
}

export const getRewardLines = cache(
  async (currency: string | undefined, locationId: string | undefined) =>
    rewardLines((await getLoyaltyProgram()).data, currency, locationId),
);

/** Whether the restaurant runs a rewards program at this site's location. */
export const hasRewards = async (site: Site) =>
  (await getRewardLines(site.details?.currency, site.location?.id).catch(
    () => undefined,
  )) !== undefined;

import { expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  activityWords,
  checkAdjustment,
  checkOverride,
  dayWords,
  emptyAdjust,
  everyMember,
  ledgerWords,
  managerLimitWords,
  memberProblem,
  memberQuery,
  overrideFormOf,
  pendingLapses,
  pendingTitle,
  pendingWhy,
  pointsWords,
  signed,
  standingLine,
  tierWords,
  waitsForOwner,
} from "./member-rules";

const zone = "America/Chicago";
const now = new Date("2026-12-27T18:00:00Z");

it("says a day with its year only in another year", () => {
  expect(dayWords("2026-12-24T20:00:00Z", zone, now)).toBe("Dec 24");
  expect(dayWords("2025-03-02T20:00:00Z", zone, now)).toBe("Mar 2, 2025");
  // 03:00 UTC on the 25th is still the 24th in Chicago.
  expect(dayWords("2026-12-25T03:00:00Z", zone, now)).toBe("Dec 24");
  expect(dayWords(undefined, zone, now)).toBe("");
});

it("turns the filters into what the backend takes", () => {
  expect(memberQuery(everyMember)).toEqual({ sort: "balance,desc" });
  expect(
    memberQuery({
      search: "  noor ",
      tier: "t2",
      withPoints: true,
      sort: "name,asc",
    }),
  ).toEqual({
    search: "noor",
    tierId: "t2",
    hasBalance: true,
    sort: "name,asc",
  });
  // "No tier" is its own filter, never sent with a tier.
  expect(memberQuery({ ...everyMember, tier: "none" })).toEqual({
    withoutTier: true,
    sort: "balance,desc",
  });
});

it("words a member's row", () => {
  expect(tierWords({ tierName: "Gold", tierOverridden: true })).toBe(
    "Gold · set by staff",
  );
  expect(tierWords({ tierName: "Gold" })).toBe("Gold");
  expect(tierWords({})).toBe("No tier");
  expect(
    activityWords({ lastActivityAt: "2026-12-24T20:00:00Z" }, zone, now),
  ).toBe("Last active Dec 24");
  expect(
    activityWords(
      {
        leftAt: "2026-12-02T20:00:00Z",
        lastActivityAt: "2026-11-01T20:00:00Z",
      },
      zone,
      now,
    ),
  ).toBe("Left the program Dec 2");
  expect(activityWords({ joinedAt: "2026-12-20T20:00:00Z" }, zone, now)).toBe(
    "Joined Dec 20",
  );
  expect(activityWords({}, zone, now)).toBe("No activity yet");
  expect(pointsWords(1)).toBe("1 point");
  expect(pointsWords(1240)).toBe("1,240 points");
  expect(pointsWords(undefined)).toBe("0 points");
});

it("says a member's standing in one line", () => {
  expect(
    standingLine(
      {
        rewardsRedeemed: 4,
        standing: { joinedAt: "2026-03-09T15:00:00Z", tier: { name: "Gold" } },
        tierOverride: { inForce: true, tierName: "Gold" },
      },
      zone,
      now,
    ),
  ).toBe(
    "Gold until cleared (set by staff) · joined Mar 2026 · 4 rewards claimed",
  );
  expect(
    standingLine(
      {
        rewardsRedeemed: 1,
        standing: { tier: { name: "Silver" } },
        tierOverride: {
          inForce: true,
          tierName: "Gold",
          until: "2027-02-01T05:59:00Z",
        },
      },
      zone,
      now,
    ),
  ).toBe("Gold until Jan 31, 2027 (set by staff) · 1 reward claimed");
  // An override that has run out says nothing.
  expect(
    standingLine(
      {
        standing: { leftAt: "2026-12-02T20:00:00Z" },
        tierOverride: { inForce: false, tierName: "Gold" },
      },
      zone,
      now,
    ),
  ).toBe("No tier · left the program Dec 2 · 0 rewards claimed");
});

it("words each kind of line in the points history", () => {
  expect(ledgerWords({ type: "EARN" })).toBe("Earned on an order");
  expect(ledgerWords({ type: "REDEEM", rewardName: "$10 off" })).toBe(
    "Spent on $10 off",
  );
  expect(ledgerWords({ type: "REDEEM" })).toBe("Spent at checkout");
  expect(
    ledgerWords({
      type: "ADJUSTMENT",
      reason: "Birthday gift",
      createdByName: "Asha Rai",
    }),
  ).toBe("Adjustment: “Birthday gift” · by Asha Rai");
  expect(
    ledgerWords({ type: "CAMPAIGN_BONUS", campaignName: "Double Tuesday" }),
  ).toBe("Bonus from Double Tuesday");
  for (const type of [
    "SIGNUP_BONUS",
    "BIRTHDAY_BONUS",
    "REDEEM_REVERSAL",
    "EARN_REVERSAL",
    "SIGNUP_BONUS_REVERSAL",
    "EXPIRY",
    "OWED_RECOVERY",
  ] as const)
    expect(ledgerWords({ type })).not.toMatch(/[A-Z]{3}|_/);
  expect(signed(42)).toBe("+42");
  expect(signed(-1200)).toBe("−1,200");
});

it("checks an adjustment as the backend will", () => {
  expect(checkAdjustment(emptyAdjust, 310).errors).toEqual({
    points: "Give a whole number of points, 1 or more.",
    reason: "Say why. The guest reads this in their points history.",
  });
  expect(
    checkAdjustment(
      { way: "add", points: "1,200", reason: " Sorry ", note: " phone " },
      310,
    ).request,
  ).toEqual({ points: 1200, reason: "Sorry", internalNote: "phone" });
  expect(
    checkAdjustment(
      { way: "take", points: "200", reason: "Mistake", note: "" },
      310,
    ).request,
  ).toEqual({ points: -200, reason: "Mistake" });
  expect(
    checkAdjustment({ way: "take", points: "311", reason: "x", note: "" }, 310)
      .errors.points,
  ).toBe("They hold 310 points. You cannot take more than that.");
  expect(
    checkAdjustment({ way: "take", points: "1", reason: "x", note: "" }, 0)
      .errors.points,
  ).toBe("They hold no points to take.");
  for (const points of ["0", "-5", "1.5", "ten", "1000001"])
    expect(
      checkAdjustment({ way: "add", points, reason: "x", note: "" }, 0).errors
        .points,
    ).toBeTruthy();
  expect(
    checkAdjustment(
      {
        way: "add",
        points: "5",
        reason: "r".repeat(256),
        note: "n".repeat(1001),
      },
      0,
    ).errors,
  ).toEqual({
    reason: "The reason is at most 255 characters.",
    note: "The note is at most 1,000 characters.",
  });
});

it("knows what waits for an owner, and tells a manager", () => {
  expect(waitsForOwner(500, false)).toBe(false);
  expect(waitsForOwner(501, false)).toBe(true);
  expect(waitsForOwner(-600, false)).toBe(true);
  expect(waitsForOwner(900_000, true)).toBe(false);
  expect(managerLimitWords(undefined, "Noor Aziz")).toBe(
    "As a manager you can add or take up to 500 points at a time, and add up to 1,000 in 24 hours. More than that waits for an owner to approve.",
  );
  expect(managerLimitWords(600, "Noor Aziz")).toBe(
    "As a manager you can add or take up to 500 points at a time, and add up to 1,000 in 24 hours. 600 points will wait for an owner to approve; Noor’s balance does not change until then.",
  );
  expect(managerLimitWords(600, undefined)).toContain(
    "the member’s balance does not change",
  );
});

it("words an adjustment that waits", () => {
  const pending = {
    points: 600,
    requestedAt: "2026-12-26T16:00:00Z",
    why: "OVER_ONE_ADJUSTMENT" as const,
  };
  expect(pendingTitle(pending, "Noor Aziz")).toBe("+600 points for Noor Aziz");
  expect(pendingTitle({ points: -700 }, undefined)).toBe(
    "−700 points for a member",
  );
  expect(pendingWhy(pending, zone, now)).toBe(
    "Asked Dec 26 by a manager · over the 500-point limit",
  );
  expect(pendingWhy({ ...pending, why: "OVER_DAILY_TOTAL" }, zone, now)).toBe(
    "Asked Dec 26 by a manager · over 1,000 points added in 24 hours",
  );
  expect(pendingLapses(pending, zone, now)).toBe(
    "Lapses Jan 2, 2027 if nobody decides",
  );
});

it("checks a tier set by staff", () => {
  expect(overrideFormOf(undefined, zone)).toEqual({
    tierId: "",
    until: "cleared",
    date: "",
    note: "",
  });
  expect(
    overrideFormOf(
      {
        tierOverride: {
          inForce: true,
          tierId: "t2",
          until: "2027-02-01T05:59:00Z",
        },
      },
      zone,
    ),
  ).toMatchObject({ tierId: "t2", until: "date", date: "2027-01-31" });
  expect(
    checkOverride({ tierId: "", until: "date", date: "", note: "" }, zone, now)
      .errors,
  ).toEqual({ tierId: "Choose the tier.", date: "Give the last day." });
  expect(
    checkOverride(
      { tierId: "t2", until: "date", date: "2026-12-26", note: "" },
      zone,
      now,
    ).errors.date,
  ).toBe("The day must be today or later.");
  // Today counts: it lasts to the end of the day on the restaurant's clock.
  expect(
    checkOverride(
      { tierId: "t2", until: "date", date: "2026-12-27", note: " VIP " },
      zone,
      now,
    ).request,
  ).toEqual({ tierId: "t2", until: "2026-12-28T05:59:00.000Z", note: "VIP" });
  expect(
    checkOverride(
      { tierId: "t2", until: "cleared", date: "2026-01-01", note: "" },
      zone,
      now,
    ).request,
  ).toEqual({ tierId: "t2" });
});

it("says the backend's refusals in plain words", () => {
  const refusal = (code: string, status = 422) =>
    memberProblem(
      new ApiProblem({ code, title: "x" }, new Response(null, { status })),
    );
  expect(refusal("LOYALTY_ADJUSTMENT_SELF")).toMatch(/your own points/);
  expect(refusal("LOYALTY_INSUFFICIENT_POINTS")).toMatch(/do not hold/);
  expect(refusal("LOYALTY_PENDING_ADJUSTMENT_DECIDED", 409)).toMatch(
    /already decided/,
  );
  expect(refusal("SOMETHING_ELSE", 403)).toBe("Your role does not allow this.");
});

import { expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  checkProgram,
  checkReward,
  checkTier,
  lowerWorthWarning,
  memberWords,
  monthSoFar,
  offWarning,
  programExample,
  programFormOf,
  programTiles,
  rewardFormOf,
  rewardGives,
  rewardProblem,
  rewardSentence,
  tierExample,
  tierFormOf,
  tierReach,
  worthOf,
} from "./reward-rules";

const zone = "America/Chicago";
const words = {
  currency: "USD",
  timeZone: zone,
  itemName: (id: string) => (id === "i1" ? "Sel roti" : undefined),
  locationName: (id: string) => (id === "loc" ? "Downtown" : undefined),
  tierName: (id: string) => (id === "t2" ? "Gold" : undefined),
};
const saved = {
  enabled: true,
  pointsPerDollar: "1.00",
  signupBonus: 50,
  pointsDiscountEnabled: true,
  redeemPoints: 100,
  redeemValue: "5.00",
  minRedeemPoints: 100,
  maxRedeemPercent: 50,
  expiryEnabled: true,
  expiryMonths: 12,
  tiersEnabled: true,
  tierWindowMonths: 12,
  locationIds: [],
  version: 3,
};

it("shows a program never saved with the usual rules, switched off", () => {
  const form = programFormOf(undefined);
  expect(form.enabled).toBe(false);
  expect(form.pointsPerDollar).toBe("1");
  expect(checkProgram(form).request).toMatchObject({
    enabled: false,
    pointsPerDollar: "1.00",
    redeemPoints: 100,
    redeemValue: "5.00",
  });
});

it("sends a saved program back unchanged", () => {
  const { version: _version, ...request } = saved;
  expect(checkProgram(programFormOf(saved)).request).toEqual(request);
});

it("refuses program rules the backend would refuse", () => {
  const form = programFormOf(saved);
  const { errors, request } = checkProgram({
    ...form,
    pointsPerDollar: "1001",
    signupBonus: "-1",
    redeemPoints: "0",
    redeemValue: "0",
    maxRedeemPercent: "101",
    expiryMonths: "0",
    tierWindowMonths: "121",
  });
  expect(request).toBeUndefined();
  expect(Object.keys(errors).sort()).toEqual([
    "expiryMonths",
    "maxRedeemPercent",
    "pointsPerDollar",
    "redeemPoints",
    "redeemValue",
    "signupBonus",
    "tierWindowMonths",
  ]);
  expect(
    checkProgram({ ...form, minRedeemPoints: "50" }).errors.minRedeemPoints,
  ).toBe("It cannot be fewer than one block of 100 points.");
  // All time is a tier window too.
  expect(
    checkProgram({ ...form, tierWindowMonths: "0" }).request?.tierWindowMonths,
  ).toBe(0);
});

it("works an example from the rules as typed", () => {
  expect(worthOf(250, saved)).toBe(10);
  expect(programExample(saved, "USD")).toBe(
    "A $40.00 order earns 40 points. 200 points take $10.00 off, and points pay at most $20.00 of this order.",
  );
  expect(
    programExample(
      { ...saved, pointsPerDollar: "2.00", pointsDiscountEnabled: false },
      "USD",
    ),
  ).toBe(
    "A $40.00 order earns 80 points. Members do not pay with points; they spend them on rewards.",
  );
});

it("warns only when a change makes points worth less", () => {
  const held = { members: 1052, points: 96_400 };
  expect(
    lowerWorthWarning(saved, { ...saved, redeemValue: "2.50" }, held, "USD"),
  ).toBe(
    "This makes points worth less. 1,052 members hold 96,400 points, worth $4,820.00 now and $2,410.00 after this change.",
  );
  expect(
    lowerWorthWarning(
      saved,
      { ...saved, pointsDiscountEnabled: false },
      { members: 1, points: 300 },
      "USD",
    ),
  ).toBe(
    "This makes points worth less. 1 member holds 300 points, worth $15.00 now and nothing at checkout after this change.",
  );
  expect(
    lowerWorthWarning(saved, { ...saved, redeemValue: "6.00" }, held, "USD"),
  ).toBeUndefined();
  expect(
    lowerWorthWarning(
      saved,
      { ...saved, pointsPerDollar: "0.50" },
      held,
      "USD",
    ),
  ).toBeUndefined();
  expect(
    lowerWorthWarning(
      saved,
      { ...saved, redeemValue: "1.00" },
      { members: 0, points: 0 },
      "USD",
    ),
  ).toBeUndefined();
});

it("says members keep their points when the program is turned off", () => {
  expect(offWarning({ members: 3, points: 420 })).toContain(
    "Members keep their 420 points, and can use them again",
  );
  expect(offWarning({ members: undefined, points: undefined })).toContain(
    "Members keep their points",
  );
});

it("sums the program up in tiles", () => {
  expect(programTiles(saved, "USD")).toEqual([
    { label: "Earning", value: "1 point", note: "for every $1 spent" },
    {
      label: "Spending",
      value: "100 points",
      note: "take $5.00 off an order",
    },
    {
      label: "First order",
      value: "50 points",
      note: "with a member’s first order",
    },
    {
      label: "Expiry",
      value: "12 months",
      note: "without an order, points expire",
    },
  ]);
  expect(
    programTiles(
      {
        ...saved,
        pointsDiscountEnabled: false,
        signupBonus: 0,
        expiryEnabled: false,
      },
      "USD",
    ).map((tile) => tile.value),
  ).toEqual(["1 point", "On rewards"]);
});

const reward = {
  ...rewardFormOf(undefined, zone),
  name: " Free sel roti ",
  pointsCost: "150",
  menuItemId: "i1",
};

it("builds a reward with only its kind's terms", () => {
  expect(checkReward(reward, zone).request).toEqual({
    name: "Free sel roti",
    type: "FREE_ITEM",
    pointsCost: 150,
    menuItemId: "i1",
    active: true,
    locationIds: [],
    displayOrder: 0,
  });
  const percent = checkReward(
    {
      ...reward,
      kind: "PERCENT_OFF",
      percentOff: "10",
      maxDiscount: "8",
      amountOff: "5.00",
      minSubtotal: "20",
      maxPerMember: "1",
      maxRedemptions: "500",
      minTierId: "t2",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      locationIds: ["loc"],
    },
    zone,
  ).request;
  expect(percent).toMatchObject({
    type: "PERCENT_OFF",
    percentOff: 10,
    maxDiscount: "8.00",
    minSubtotal: "20.00",
    startsAt: "2026-12-01T06:00:00.000Z",
    endsAt: "2027-01-01T05:59:00.000Z",
  });
  expect(percent).not.toHaveProperty("menuItemId");
  expect(percent).not.toHaveProperty("amountOff");
  expect(percent && rewardSentence(percent, words)).toBe(
    "Gold members with 150 points can claim 10% off an order, up to $8.00, at Downtown, from Dec 1, 2026 to Dec 31, 2026. On orders of $20.00 or more. Once per member. 500 times in all.",
  );
});

it("refuses a reward the backend would refuse", () => {
  expect(
    checkReward({ ...reward, name: "", pointsCost: "0", menuItemId: "" }, zone)
      .errors,
  ).toEqual({
    name: "Give the reward a name guests will read.",
    pointsCost: "Give what it costs in points, 1 or more.",
    menuItemId: "Choose the item that is free.",
  });
  expect(
    checkReward({ ...reward, kind: "AMOUNT_OFF", amountOff: "0" }, zone).errors
      .amountOff,
  ).toBeDefined();
  expect(
    checkReward({ ...reward, kind: "PERCENT_OFF", percentOff: "101" }, zone)
      .errors.percentOff,
  ).toBeDefined();
  expect(
    checkReward(
      { ...reward, startDate: "2026-12-10", endDate: "2026-12-01" },
      zone,
    ).errors.endDate,
  ).toBe("It must end on or after the day it starts.");
});

it("reads a saved reward back into the form", () => {
  const form = rewardFormOf(
    {
      id: "r1",
      name: "$5 off",
      type: "AMOUNT_OFF",
      pointsCost: 100,
      amountOff: "5.00",
      startsAt: "2026-12-01T06:00:00Z",
      endsAt: "2027-01-01T05:59:00Z",
      active: false,
      displayOrder: 4,
      imageUrl: "https://img.example.test/a.jpg",
    },
    zone,
  );
  expect(form).toMatchObject({
    kind: "AMOUNT_OFF",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    active: false,
  });
  // What this screen does not set is kept.
  expect(checkReward(form, zone).request).toMatchObject({
    displayOrder: 4,
    imageUrl: "https://img.example.test/a.jpg",
  });
});

it("says what a reward gives", () => {
  expect(rewardGives({ type: "FREE_ITEM", menuItemId: "i1" }, words)).toBe(
    "a free Sel roti",
  );
  expect(rewardGives({ type: "FREE_ITEM", menuItemId: "gone" }, words)).toBe(
    "a free item",
  );
  expect(rewardGives({ type: "AMOUNT_OFF", amountOff: "5.00" }, words)).toBe(
    "$5.00 off an order",
  );
  expect(
    rewardSentence(
      { type: "AMOUNT_OFF", amountOff: "5.00", pointsCost: 1, locationIds: [] },
      words,
    ),
  ).toBe(
    "Members with 1 point can claim $5.00 off an order, at every location, with no end date.",
  );
});

it("checks a tier and says how it is reached", () => {
  const form = {
    ...tierFormOf(undefined),
    name: " Gold ",
    minPoints: "500",
    earnMultiplier: "1.5",
    benefits: "Free delivery",
  };
  const { request } = checkTier(form);
  expect(request).toEqual({
    name: "Gold",
    minPoints: 500,
    earnMultiplier: "1.50",
    benefits: "Free delivery",
    active: true,
  });
  expect(request && tierExample(request, saved, 12, "USD")).toBe(
    "Gold: 500 points in the last 12 months. A $40.00 order earns 60 points, not 40.",
  );
  expect(checkTier({ ...form, name: "", earnMultiplier: "11" }).errors).toEqual(
    expect.objectContaining({
      name: expect.any(String),
      earnMultiplier: expect.any(String),
    }),
  );
  expect(tierReach(0, 12)).toBe("From the first order");
  expect(tierReach(500, 0)).toBe("500 points in all");
  expect(tierReach(500, 1)).toBe("500 points in the last month");
  expect(memberWords(1)).toBe("1 guest");
  expect(memberWords(1052)).toBe("1,052 guests");
  expect(memberWords(undefined)).toBe("");
});

it("puts the backend's refusals in plain words", () => {
  const refusal = (code: string) =>
    rewardProblem(
      new ApiProblem({ code, title: "x" }, new Response(null, { status: 409 })),
    );
  expect(refusal("LOYALTY_TIER_NAME_TAKEN")).toContain(
    "Another tier already has this name",
  );
  expect(refusal("LOYALTY_TIER_IN_USE")).toContain("still needs this tier");
});

it("asks for the month so far on the restaurant's clock", () => {
  expect(monthSoFar(new Date("2026-12-01T03:00:00Z"), zone)).toEqual({
    from: "2026-11-01",
    to: "2026-11-30",
    timeZone: zone,
  });
});

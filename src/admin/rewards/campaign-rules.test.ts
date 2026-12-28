import { expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  type CampaignForm,
  campaignFormOf,
  campaignGives,
  campaignProblem,
  campaignReach,
  campaignSentence,
  checkCampaign,
  daysWords,
} from "./campaign-rules";

const zone = "America/Chicago";
const words = {
  timeZone: zone,
  itemName: (id: string) => ({ i1: "Chicken momo", i2: "Sel roti" })[id],
  tierName: (id: string) => ({ t2: "Gold" })[id],
  locationName: (id: string) => ({ loc: "Downtown", loc2: "Riverside" })[id],
};
const blank = campaignFormOf(undefined, zone);
const form = (patch: Partial<CampaignForm>): CampaignForm => ({
  ...blank,
  name: "Campaign",
  ...patch,
});

it("starts a new campaign as more points, running", () => {
  expect(blank).toMatchObject({ kind: "MULTIPLIER", active: true, name: "" });
});

it("reads a saved campaign into the form, on the restaurant's clock", () => {
  expect(
    campaignFormOf(
      {
        name: "Double points Tuesday",
        type: "MULTIPLIER",
        multiplier: "2.00",
        daysOfWeek: ["TUESDAY"],
        startsAt: "2027-01-05T06:00:00Z",
        endsAt: "2027-02-01T05:59:00Z",
        active: false,
        description: "kept",
      },
      zone,
    ),
  ).toMatchObject({
    multiplier: "2",
    daysOfWeek: ["TUESDAY"],
    startDate: "2027-01-05",
    endDate: "2027-01-31",
    active: false,
    description: "kept",
  });
});

it("sends more points with a multiplier and nothing of the other kinds", () => {
  expect(
    checkCampaign(
      form({
        name: " Double points Tuesday ",
        multiplier: "2",
        bonusPoints: "50",
        menuItemIds: ["i1"],
        daysOfWeek: ["TUESDAY"],
        startDate: "2027-01-05",
      }),
      zone,
    ).request,
  ).toEqual({
    name: "Double points Tuesday",
    type: "MULTIPLIER",
    multiplier: "2.00",
    menuItemIds: [],
    daysOfWeek: ["TUESDAY"],
    locationIds: [],
    startsAt: "2027-01-05T06:00:00.000Z",
    active: true,
  });
});

it("refuses a multiplier of 1 or less, or above 10", () => {
  for (const multiplier of ["", "1", "0.5", "10.5", "two"])
    expect(checkCampaign(form({ multiplier }), zone).errors.multiplier).toBe(
      "Give a number above 1 and at most 10, such as 2 or 1.5.",
    );
  expect(
    checkCampaign(form({ multiplier: "1.5×" }), zone).request,
  ).toMatchObject({ multiplier: "1.50" });
  expect(checkCampaign(form({ multiplier: "10" }), zone).request).toMatchObject(
    {
      multiplier: "10.00",
    },
  );
});

it("sends an item bonus with its points and items, and needs an item", () => {
  expect(
    checkCampaign(form({ kind: "ITEM_BONUS", bonusPoints: "25" }), zone).errors,
  ).toEqual({ menuItemIds: "Choose at least one item that earns the bonus." });
  expect(
    checkCampaign(
      form({
        kind: "ITEM_BONUS",
        bonusPoints: "25",
        multiplier: "3",
        menuItemIds: ["i2"],
        locationIds: ["loc"],
        // Sent in the week's order, whatever order they were ticked in.
        daysOfWeek: ["SUNDAY", "SATURDAY"],
      }),
      zone,
    ).request,
  ).toEqual({
    name: "Campaign",
    type: "ITEM_BONUS",
    bonusPoints: 25,
    menuItemIds: ["i2"],
    daysOfWeek: ["SATURDAY", "SUNDAY"],
    locationIds: ["loc"],
    active: true,
  });
});

it("sends a first-order bonus with points and no items", () => {
  expect(
    checkCampaign(
      form({
        kind: "FIRST_ORDER",
        bonusPoints: "1,000",
        menuItemIds: ["i1"],
        minTierId: "t2",
      }),
      zone,
    ).request,
  ).toEqual({
    name: "Campaign",
    type: "FIRST_ORDER",
    bonusPoints: 1000,
    menuItemIds: [],
    daysOfWeek: [],
    locationIds: [],
    minTierId: "t2",
    active: true,
  });
  for (const bonusPoints of ["", "0", "1.5", "1000001"])
    expect(
      checkCampaign(form({ kind: "FIRST_ORDER", bonusPoints }), zone).errors
        .bonusPoints,
    ).toBe("Give a whole number of points, from 1 to 1,000,000.");
});

it("sends a birthday bonus without days or locations", () => {
  expect(
    checkCampaign(
      form({
        kind: "BIRTHDAY",
        bonusPoints: "100",
        daysOfWeek: ["MONDAY"],
        locationIds: ["loc"],
        active: false,
        description: "kept",
      }),
      zone,
    ).request,
  ).toEqual({
    name: "Campaign",
    type: "BIRTHDAY",
    bonusPoints: 100,
    menuItemIds: [],
    daysOfWeek: [],
    locationIds: [],
    description: "kept",
    active: false,
  });
});

it("needs a name, and an end on or after the start", () => {
  expect(
    checkCampaign(form({ name: " ", multiplier: "2" }), zone).errors,
  ).toEqual({ name: "Give the campaign a name." });
  expect(
    checkCampaign(
      form({ multiplier: "2", startDate: "2027-01-05", endDate: "2027-01-04" }),
      zone,
    ).errors,
  ).toEqual({ endDate: "It must end on or after the day it starts." });
  expect(
    checkCampaign(
      form({ multiplier: "2", startDate: "2027-01-05", endDate: "2027-01-05" }),
      zone,
    ).request,
  ).toMatchObject({
    startsAt: "2027-01-05T06:00:00.000Z",
    endsAt: "2027-01-06T05:59:00.000Z",
  });
});

it("says each kind in one sentence", () => {
  const terms = {
    menuItemIds: [],
    daysOfWeek: [],
    locationIds: [],
  };
  expect(
    campaignSentence(
      {
        ...terms,
        type: "MULTIPLIER",
        multiplier: "2.00",
        daysOfWeek: ["TUESDAY"],
        startsAt: "2027-01-05T06:00:00Z",
      },
      words,
    ),
  ).toBe(
    "Every member earns 2× points on Tuesdays, at every location, from Jan 5, 2027, with no end date.",
  );
  expect(
    campaignSentence(
      {
        ...terms,
        type: "ITEM_BONUS",
        bonusPoints: 25,
        menuItemIds: ["i1", "i2"],
        locationIds: ["loc", "loc2"],
        minTierId: "t2",
        endsAt: "2027-02-01T05:59:00Z",
      },
      words,
    ),
  ).toBe(
    "Gold members and above earn 25 extra points for each Chicken momo or Sel roti, at Downtown and Riverside, until Jan 31, 2027.",
  );
  expect(
    campaignSentence({ ...terms, type: "FIRST_ORDER", bonusPoints: 1 }, words),
  ).toBe(
    "Every member earns 1 extra point on their first order, at every location, with no end date.",
  );
  // A birthday has no days or places, even if some were left in the form.
  expect(
    campaignSentence(
      {
        ...terms,
        type: "BIRTHDAY",
        bonusPoints: 100,
        daysOfWeek: ["MONDAY"],
        locationIds: ["loc"],
      },
      words,
    ),
  ).toBe("Every member gets 100 points on their birthday, with no end date.");
});

it("counts the items when their names are not known", () => {
  const terms = {
    type: "ITEM_BONUS" as const,
    bonusPoints: 10,
    daysOfWeek: [],
    locationIds: [],
  };
  expect(campaignGives({ ...terms, menuItemIds: ["gone"] }, words)).toBe(
    "10 extra points for each chosen item",
  );
  expect(campaignGives({ ...terms, menuItemIds: ["i1", "gone"] }, words)).toBe(
    "10 extra points for each of 2 chosen items",
  );
});

it("says the days, or nothing for every day", () => {
  expect(daysWords([])).toBe("");
  expect(daysWords(undefined)).toBe("");
  expect(daysWords(["SUNDAY", "SATURDAY"])).toBe("on Saturdays and Sundays");
  expect(daysWords(["MONDAY", "WEDNESDAY", "FRIDAY"])).toBe(
    "on Mondays, Wednesdays and Fridays",
  );
  expect(
    daysWords([
      "MONDAY",
      "TUESDAY",
      "WEDNESDAY",
      "THURSDAY",
      "FRIDAY",
      "SATURDAY",
      "SUNDAY",
    ]),
  ).toBe("");
});

it("says what a campaign has given", () => {
  expect(campaignReach({ membersReached: 214, pointsAwarded: 9840 })).toBe(
    "Reached 214 members · 9,840 points given",
  );
  expect(campaignReach({ membersReached: 1, pointsAwarded: 1 })).toBe(
    "Reached 1 member · 1 point given",
  );
  expect(campaignReach({})).toBe("No points given yet");
});

it("says the backend's refusals in plain words", () => {
  const refusal = (code: string) =>
    campaignProblem(
      new ApiProblem({ code, title: "x" }, new Response(null, { status: 422 })),
    );
  expect(refusal("LOYALTY_CAMPAIGN_LIMIT")).toMatch(/Archive one first/);
  expect(refusal("LOYALTY_MENU_ITEM_UNKNOWN")).toMatch(/no longer on the menu/);
});

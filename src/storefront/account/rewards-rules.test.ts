import { expect, test } from "vitest";
import {
  daysIn,
  historyLine,
  pointsWords,
  rewardGives,
  rewardMissing,
  signed,
  usableValue,
} from "./rewards-rules";

test("points read in words and with their sign", () => {
  expect(pointsWords(1)).toBe("1 point");
  expect(pointsWords(1250)).toBe("1,250 points");
  expect(pointsWords(undefined)).toBe("0 points");
  expect(signed(35)).toBe("+35");
  expect(signed(-1200)).toBe("−1,200");
});

test("a cancelled or refunded order's points read clearly", () => {
  expect(historyLine({ type: "EARN_REVERSAL" })).toBe(
    "Points taken back: the order was cancelled or refunded",
  );
  expect(historyLine({ type: "REDEEM_REVERSAL" })).toBe(
    "Points returned: the order was cancelled or refunded",
  );
  expect(historyLine({ type: "REDEEM", rewardName: "Free chiya" })).toBe(
    "Used for Free chiya",
  );
  expect(
    historyLine({ type: "ADJUSTMENT", reason: "Sorry for the wait" }),
  ).toBe("Changed by the restaurant: Sorry for the wait");
  // A kind added to the backend later.
  expect(historyLine({ type: "NEW_KIND" as never })).toBe("Other change");
});

test("a reward says what it gives and what is missing", () => {
  expect(rewardGives({ type: "AMOUNT_OFF", amountOff: "5.00" }, "USD")).toBe(
    "$5.00 off your order",
  );
  expect(
    rewardGives(
      { type: "PERCENT_OFF", percentOff: 10, maxDiscount: "8.00" },
      "USD",
    ),
  ).toBe("10% off your order, up to $8.00");
  expect(rewardMissing({ unlocked: true }, "USD")).toBeUndefined();
  expect(
    rewardMissing({ reason: "NOT_ENOUGH_POINTS", pointsNeeded: 25 }, "USD"),
  ).toBe("25 points to go");
  expect(
    rewardMissing({ reason: "TIER_REQUIRED", minTierName: "Gold" }, "USD"),
  ).toBe("For Gold members");
  expect(
    rewardMissing(
      { reason: "BELOW_MIN_SUBTOTAL", minSubtotal: "20.00" },
      "USD",
    ),
  ).toBe("For orders of $20.00 or more");
  expect(rewardMissing({ reason: "LATER" as never }, "USD")).toBe(
    "Not available right now",
  );
});

test("February has a 29th, April no 31st", () => {
  expect(daysIn(2)).toBe(29);
  expect(daysIn(4)).toBe(30);
});

test("points: shows the backend's figure and does no sums", () => {
  // 162 points in steps of 100, each worth $5.00: $5.00, never $8.10.
  expect(usableValue({ balance: 162, balanceValue: "5.00" }, "USD")).toEqual({
    usable: "$5.00",
    tooFew: false,
  });
  expect(
    usableValue({ balance: 100, balanceValue: "5.00" }, "USD").usable,
  ).toBe("$5.00");
  expect(
    usableValue({ balance: 250, balanceValue: "10.00" }, "USD").usable,
  ).toBe("$10.00");
});

test("points: shows no money for a balance below one step", () => {
  expect(usableValue({ balance: 62, balanceValue: "0.00" }, "USD")).toEqual({
    usable: "",
    tooFew: true,
  });
  expect(usableValue({ balance: 99, balanceValue: "0" }, "USD").usable).toBe(
    "",
  );
});

test("points: says nothing with no points at all", () => {
  expect(usableValue({ balance: 0, balanceValue: "0.00" }, "USD")).toEqual({
    usable: "",
    tooFew: false,
  });
});

test("points: says nothing when paying with points is off, or the figure is unreadable", () => {
  expect(usableValue({ balance: 162 }, "USD")).toEqual({
    usable: "",
    tooFew: false,
  });
  expect(usableValue({ balance: 162, balanceValue: "lots" }, "USD")).toEqual({
    usable: "",
    tooFew: false,
  });
});

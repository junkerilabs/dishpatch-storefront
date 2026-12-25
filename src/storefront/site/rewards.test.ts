import { describe, expect, it } from "vitest";
import { rewardLines } from "./rewards";

const program = {
  enabled: true,
  pointsPerDollar: "1.00",
  pointsDiscountEnabled: true,
  redeemPoints: 100,
  redeemValue: "5.00",
  signupBonus: 0,
  locationIds: [],
};

describe("how rewards work, in the restaurant's own figures", () => {
  it("says what an order earns and what points buy", () => {
    expect(rewardLines(program, "USD")).toEqual([
      "Earn 1 point for every $1 you spend.",
      "100 points take $5.00 off an order.",
    ]);
  });

  it("uses whatever rates the restaurant set", () => {
    expect(
      rewardLines(
        {
          ...program,
          pointsPerDollar: "2.50",
          redeemPoints: 1500,
          redeemValue: "7.25",
          signupBonus: 50,
        },
        "USD",
      ),
    ).toEqual([
      "Earn 2.5 points for every $1 you spend.",
      "1,500 points take $7.25 off an order.",
      "Join and start with 50 points.",
    ]);
  });

  it("leaves out spending when points cannot be spent on a discount", () => {
    expect(
      rewardLines({ ...program, pointsDiscountEnabled: false }, "USD"),
    ).toEqual(["Earn 1 point for every $1 you spend."]);
  });

  it("is nothing when the program is off", () => {
    expect(rewardLines({ ...program, enabled: false }, "USD")).toBeUndefined();
    expect(rewardLines(undefined, "USD")).toBeUndefined();
  });

  it("is nothing at a location the program does not run at", () => {
    const limited = { ...program, locationIds: ["a"] };
    expect(rewardLines(limited, "USD", "b")).toBeUndefined();
    expect(rewardLines(limited, "USD", "a")).toHaveLength(2);
  });

  it("names no amounts when the currency is not known", () => {
    expect(rewardLines(program, undefined)).toEqual([]);
  });
});

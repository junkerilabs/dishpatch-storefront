import { describe, expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  checkRate,
  costKnown,
  payProblem,
  shareText,
  standingOf,
} from "./pay-rules";

describe("pay", () => {
  it("says which rate counts today", () => {
    const rate = (startsOn: string, endedAt?: string) => ({
      startsOn,
      endedAt,
    });
    expect(
      standingOf(
        [
          rate("2027-02-01"),
          rate("2027-01-01", "2027-01-01T12:00:00Z"),
          rate("2027-01-01"),
          rate("2026-01-01"),
        ],
        "2027-01-02",
      ),
    ).toEqual(["later", "ended", "now", "before"]);
    expect(standingOf([rate("2027-02-01")], "2027-01-02")).toEqual(["later"]);
  });

  it("takes an amount above nothing and a first day", () => {
    expect(checkRate("16.5", "2027-01-01")).toEqual({
      errors: {},
      hourlyRate: "16.50",
    });
    for (const wrong of ["", "0", "abc", "-3", "10000", "1.234"])
      expect(checkRate(wrong, "2027-01-01").errors.amount).toBeDefined();
    expect(checkRate("16", "").errors.startsOn).toBeDefined();
  });

  it("shows a share, and no cost where nothing is known", () => {
    expect(shareText("0.2841")).toBe("28.4%");
    expect(shareText(undefined)).toBeUndefined();
    expect(costKnown({ cost: "0.00", withoutRateMinutes: 60 })).toBe(false);
    expect(costKnown({ cost: "0.00", withoutRateMinutes: 0 })).toBe(true);
    expect(costKnown({ cost: "5.00", withoutRateMinutes: 60 })).toBe(true);
  });

  it("says what a refusal means", () => {
    const refused = (code: string) =>
      payProblem(new ApiProblem({ code }, new Response(null, { status: 403 })));
    expect(refused("PAY_NOT_ALLOWED")).toMatch(/don’t have access to pay/);
    expect(refused("STALE_VERSION")).toMatch(/Someone else/);
    expect(refused("OTHER")).toBeUndefined();
    expect(payProblem(new Error("x"))).toBeUndefined();
  });
});

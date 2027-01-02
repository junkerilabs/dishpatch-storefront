import { describe, expect, it } from "vitest";
import {
  cutWeeksText,
  datesOf,
  datesProblem,
  periodOf,
  shifted,
  startOfWeek,
} from "./period-rules";

// A Saturday.
const today = "2027-01-02";

describe("the named periods", () => {
  it("go by the location's own first day of the week", () => {
    expect(startOfWeek(today)).toBe("2026-12-28");
    expect(startOfWeek(today, "SATURDAY")).toBe(today);
    expect(startOfWeek(today, "SUNDAY")).toBe("2026-12-27");
    expect(datesOf("week", today, "SUNDAY")).toEqual({
      from: "2026-12-27",
      to: today,
    });
    expect(datesOf("lastWeek", today)).toEqual({
      from: "2026-12-21",
      to: "2026-12-27",
    });
    expect(datesOf("twoWeeks", today)).toEqual({
      from: "2026-12-14",
      to: "2026-12-27",
    });
  });

  it("have whole months, over the year's end too", () => {
    expect(datesOf("month", today)).toEqual({
      from: "2027-01-01",
      to: "2027-01-31",
    });
    const december = { from: "2026-12-01", to: "2026-12-31" };
    expect(datesOf("lastMonth", today)).toEqual(december);
    expect(shifted(december, -1)).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(shifted({ from: "2027-01-01", to: "2027-01-15" }, 1)).toEqual({
      from: "2027-01-16",
      to: "2027-01-30",
    });
  });

  it("are known again from their days", () => {
    for (const name of [
      "week",
      "lastWeek",
      "twoWeeks",
      "month",
      "lastMonth",
    ] as const)
      expect(periodOf(datesOf(name, today), today)).toBe(name);
    expect(periodOf({ from: "2027-01-01", to: "2027-01-15" }, today)).toBe(
      "custom",
    );
  });
});

describe("custom dates", () => {
  it("are at most 12 months, from the first to the last", () => {
    expect(datesProblem("2026-01-01", "2026-12-31", today)).toBeUndefined();
    expect(datesProblem("2024-01-01", "2024-12-31", today)).toBeUndefined();
    expect(datesProblem("2026-01-01", "2027-01-01", today)).toBe(
      "Choose 12 months at most.",
    );
    expect(datesProblem("2027-01-02", "2027-01-01", today)).toBe(
      "The last day is before the first day.",
    );
    expect(datesProblem("", "2027-01-01", today)).toBe(
      "Choose the first and the last day.",
    );
    expect(datesProblem("2027-01-01", "2027-03-01", today)).toBe(
      "The last day is too far ahead.",
    );
  });

  it("say so where they cut a week", () => {
    const half = { from: "2027-01-01", to: "2027-01-15" };
    const weeks = ["2026-12-28", "2027-01-04", "2027-01-11"];
    expect(cutWeeksText(half, weeks)).toBe(
      "Overtime is counted by whole weeks. These dates cut the weeks of Dec 28 and Jan 11, and the overtime shows on the days it was worked.",
    );
    expect(
      cutWeeksText({ from: "2027-01-05", to: "2027-01-06" }, ["2027-01-04"]),
    ).toContain("cut the week of Jan 4,");
    expect(
      cutWeeksText({ from: "2027-01-04", to: "2027-01-10" }, ["2027-01-04"]),
    ).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { ApiProblem } from "@/api/http";
import {
  deltaWords,
  groupProblem,
  needWords,
  rulesProblem,
  ruleWords,
  typedCount,
  typedDelta,
} from "./group-rules";

describe("a group's rules in plain words", () => {
  it.each([
    [1, 1, "Required", "Choose 1"],
    [2, 2, "Required", "Choose 2"],
    [1, 3, "Required", "Choose 1 to 3"],
    [1, undefined, "Required", "Choose 1 or more"],
    [0, 3, "Optional", "Up to 3"],
    [0, 1, "Optional", "Up to 1"],
    [0, undefined, "Optional", "Choose any"],
    [0, null, "Optional", "Choose any"],
  ])("fewest %s, most %s", (minChoices, maxChoices, need, rule) => {
    expect(needWords({ minChoices, maxChoices })).toBe(need);
    expect(ruleWords({ minChoices, maxChoices })).toBe(rule);
  });
});

describe("rules that cannot be met are refused", () => {
  it("choose 3 of 2 choices", () => {
    expect(rulesProblem(3, 3, 2)).toBe(
      "Guests would have to choose 3, but the group has 2 choices. Add choices or lower the number.",
    );
  });
  it("up to 4 of 1 choice", () => {
    expect(rulesProblem(0, 4, 1)).toBe(
      "Guests could choose up to 4, but the group has 1 choice. Add choices, lower the number, or let staff pick the same one again.",
    );
  });
  it("the most below the fewest", () => {
    expect(rulesProblem(2, 1, 5)).toContain("is less than the fewest");
  });
  it("a most of zero", () => {
    expect(rulesProblem(0, 0, 5)).toContain("at least 1");
  });
  it("takes rules that can be met", () => {
    expect(rulesProblem(1, 1, 3)).toBeUndefined();
    expect(rulesProblem(0, undefined, 0)).toBeUndefined();
    expect(rulesProblem(2, 3, 3)).toBeUndefined();
    expect(rulesProblem(0, 4, 2, true)).toBeUndefined();
  });
  it("the website's guests meet the fewest without choosing twice", () => {
    expect(rulesProblem(3, 4, 2, true)).toContain("have to choose 3");
  });
});

describe("what is typed", () => {
  it("reads a count", () => {
    expect(typedCount(" 3 ")).toBe(3);
    expect(typedCount("")).toBeUndefined();
    expect(typedCount("two")).toBeUndefined();
    expect(typedCount("1.5")).toBeUndefined();
  });
  it("reads an extra price as text with two decimals", () => {
    expect(typedDelta("")).toBe("0.00");
    expect(typedDelta("1.5")).toBe("1.50");
    expect(typedDelta("+$2")).toBe("2.00");
    expect(typedDelta("-0.5")).toBe("-0.50");
    expect(typedDelta("a lot")).toBeUndefined();
  });
  it("shows an extra price with its sign", () => {
    expect(deltaWords("0.00", "USD")).toBe("No extra");
    expect(deltaWords(undefined, "USD")).toBe("No extra");
    expect(deltaWords("1.50", "USD")).toBe("+$1.50");
    expect(deltaWords("-0.50", "USD")).toBe("−$0.50");
    expect(deltaWords("1.50")).toBe("+1.50");
  });
});

it("says why a group or choice was refused", () => {
  const problem = (status: number, code: string) =>
    new ApiProblem({ code, title: code }, new Response(null, { status }));
  expect(groupProblem(problem(422, "MODIFIER_LIMITS_INVALID"))).toContain(
    "could not meet the group's rules",
  );
  expect(groupProblem(problem(422, "MODIFIER_GROUP_NOT_SHARED"))).toContain(
    "every location shares",
  );
  expect(groupProblem(problem(412, "PRECONDITION_FAILED"))).toContain(
    "Someone else",
  );
});

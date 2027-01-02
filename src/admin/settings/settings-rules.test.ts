import { describe, expect, it } from "vitest";
import type { ProfileResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import {
  actionWords,
  actorWords,
  cardWords,
  chosenTab,
  feePayerWords,
  outcomeWords,
  passwordProblem,
  percent,
  planWords,
  settingsTabsFor,
} from "./settings-rules";

const person = (role: string) => ({ roles: [role] }) as ProfileResponse;
const problem = (status: number, code: string, errors?: object[]) =>
  new ApiProblem({ code, errors } as never, new Response(null, { status }));

describe("the parts of Settings", () => {
  it("shows owners and managers the same tabs, and staff none", () => {
    const names = (role: string) =>
      settingsTabsFor(person(role)).map((tab) => tab.label);
    expect(names("OWNER")).toEqual([
      "Location and hours",
      "Delivery zones",
      "Printers",
      "Stations",
      "Devices",
      "Tables",
      "Till payment methods",
      "Order emails",
      "Fees and tax",
      "Plan",
      "Team",
      "Security",
    ]);
    expect(names("MANAGER")).toEqual(names("OWNER"));
    expect(names("STAFF")).toEqual([]);
  });

  it("keeps the kitchen's setup from an operator, whom the backend refuses", () => {
    const tabs = settingsTabsFor({
      ...person("OWNER"),
      operator: "ADMIN",
    } as ProfileResponse).map((tab) => tab.id);
    expect(tabs).toContain("printers");
    expect(tabs).not.toContain("stations");
    expect(tabs).not.toContain("devices");
    expect(tabs).not.toContain("tables");
    expect(tabs).not.toContain("ways-to-pay");
  });

  it("opens the tab the address names, or the first", () => {
    const tabs = settingsTabsFor(person("OWNER"));
    expect(chosenTab(tabs, "plan")?.id).toBe("plan");
    expect(chosenTab(tabs, undefined)?.id).toBe("location");
    expect(chosenTab(tabs, "no-such-tab")?.id).toBe("location");
    expect(chosenTab([], "plan")).toBeUndefined();
  });
});

describe("fees", () => {
  it("says who pays, and Other for a setting this build does not know", () => {
    expect(feePayerWords("RESTAURANT").title).toBe(
      "The restaurant pays the fees",
    );
    expect(feePayerWords("CUSTOMER_PLATFORM_FEE").title).toBe(
      "Guests pay a service fee",
    );
    expect(feePayerWords("CUSTOMER_SERVICE_FEE_AND_SURCHARGE").title).toBe(
      "Guests pay a service fee and a credit card surcharge",
    );
    expect(feePayerWords("SOMETHING_NEW").title).toBe("Other");
    expect(feePayerWords(undefined).title).toBe("Other");
  });

  it("writes a rate as a percentage without rounding it away", () => {
    expect(percent("0.0825")).toBe("8.25%");
    expect(percent("0.08875")).toBe("8.875%");
    expect(percent("0.03")).toBe("3%");
    expect(percent("0.1")).toBe("10%");
    expect(percent("0")).toBe("0%");
    expect(percent("0.07")).toBe("7%");
    expect(percent(undefined)).toBeUndefined();
    expect(percent("a lot")).toBeUndefined();
  });

  it("names the card", () => {
    expect(cardWords("CREDIT")).toBe("Credit card");
    expect(cardWords("DEBIT")).toBe("Debit card");
    expect(cardWords("PREPAID")).toBe("Prepaid card");
    expect(cardWords("UNKNOWN")).toBe("Other card");
  });
});

describe("a plan", () => {
  it("has a tag for each state, with the days left where there are any", () => {
    expect(planWords({ state: "ACTIVE" })).toEqual({
      label: "Active",
      tone: "ok",
      left: undefined,
    });
    expect(planWords({ state: "TRIAL_ENDING", daysLeft: 3 })).toEqual({
      label: "Trial ending",
      tone: "warn",
      left: "3 days left",
    });
    expect(planWords({ state: "TRIAL", daysLeft: 1 }).left).toBe("1 day left");
    expect(planWords({ state: "TRIAL_ENDING", daysLeft: 0 }).left).toBe(
      "ends today",
    );
    expect(planWords({ state: "PAST_DUE" }).tone).toBe("bad");
    expect(planWords({ state: "A_NEW_STATE" as never }).label).toBe("Other");
    expect(planWords(undefined).label).toBe("Other");
  });
});

describe("the activity log", () => {
  it("reads in plain words", () => {
    expect(actionWords("SIGN_IN_SUCCEEDED")).toBe("Signed in");
    expect(actionWords("ORDER_EMAIL_SETTINGS_CHANGED")).toBe(
      "Changed which order emails are sent",
    );
    // An action added later still reads as words, not as a code.
    expect(actionWords("A_NEW_KIND_OF_EVENT")).toBe("A new kind of event");
    expect(actionWords(undefined)).toBe("Other");
  });

  it("marks only what did not go through", () => {
    expect(outcomeWords("SUCCESS")).toEqual({ label: "Done", tone: "plain" });
    expect(outcomeWords("FAILURE").tone).toBe("warn");
    expect(outcomeWords("DENIED")).toEqual({ label: "Refused", tone: "bad" });
    expect(outcomeWords(undefined).label).toBe("Other");
  });

  it("names who did it", () => {
    const names = new Map([["u1", "Asha Gurung"]]);
    expect(actorWords({ actorType: "USER", actorId: "u1" }, names)).toBe(
      "Asha Gurung",
    );
    expect(actorWords({ actorType: "OPERATOR", actorId: "x" }, names)).toBe(
      "Heyord",
    );
    expect(actorWords({ actorType: "USER", actorId: "gone" }, names)).toBe(
      "Someone no longer on the team",
    );
    expect(actorWords({ actorType: "USER" }, names)).toBe("Nobody signed in");
  });
});

describe("a refused password", () => {
  it("is explained under the field it is about", () => {
    expect(passwordProblem(problem(422, "CURRENT_PASSWORD_INCORRECT"))).toEqual(
      { field: "current", text: "That is not your current password." },
    );
    expect(passwordProblem(problem(400, "PASSWORD_TOO_SHORT"))?.field).toBe(
      "new",
    );
    expect(passwordProblem(problem(400, "PASSWORD_COMPROMISED"))?.text).toMatch(
      /known leak/,
    );
    expect(
      passwordProblem(
        problem(400, "VALIDATION_FAILED", [{ message: "Too plain." }]),
      )?.text,
    ).toBe("Too plain.");
    expect(passwordProblem(problem(500, "INTERNAL"))).toBeUndefined();
    expect(passwordProblem(new Error("offline"))).toBeUndefined();
  });
});

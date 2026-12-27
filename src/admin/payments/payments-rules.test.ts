import { describe, expect, it } from "vitest";
import {
  accountWords,
  arrivalWords,
  bankWords,
  dayWords,
  exampleFor,
  flagWords,
  payoutStatusOf,
  requirementWords,
} from "./payments-rules";

describe("a Stripe account", () => {
  it("says nothing more when all is well", () => {
    const words = accountWords({ state: "ACTIVE", payoutsEnabled: true });
    expect(words.chip).toBe("Payouts are on");
    expect(words.title).toBeUndefined();
  });

  it.each([
    ["NOT_STARTED", "Not set up", /Set up a Stripe account/],
    ["ONBOARDING", "Set-up not finished", /Continue the set-up/],
    ["DISCONNECTED", "Disconnected", /Connect a Stripe account again/],
  ] as const)("says what to do next when %s", (state, chip, next) => {
    const words = accountWords({ state });
    expect(words.chip).toBe(chip);
    expect(words.next).toMatch(next);
    expect(words.next).toMatch(/cannot pay by card/);
  });

  it("tells a restricted account that still takes cards from one that does not", () => {
    expect(
      accountWords({ state: "RESTRICTED", chargesEnabled: true }).next,
    ).toMatch(/can still pay by card for now/);
    expect(
      accountWords({ state: "RESTRICTED", chargesEnabled: false }).title,
    ).toMatch(/Card payments are off/);
  });

  it("says when cards work but payouts are paused", () => {
    const words = accountWords({ state: "ACTIVE", payoutsEnabled: false });
    expect(words.chip).toBe("Payouts are paused");
    expect(words.next).toMatch(/holding the money/);
  });

  it("does not guess at a state it does not know", () => {
    expect(accountWords(undefined).chip).toBe("Unknown");
  });

  it("puts what Stripe needs in plain words, once each", () => {
    expect(
      requirementWords([
        "external_account",
        "individual.dob.day",
        "individual.dob.month",
        "individual.address.city",
        "company.registration_number",
      ]),
    ).toEqual([
      "A bank account for payouts",
      "Your date of birth",
      "Your home address",
      "Stripe asks for: company registration number",
    ]);
    expect(requirementWords(undefined)).toEqual([]);
  });
});

describe("a payout", () => {
  it("names the bank by no more than the backend sends", () => {
    expect(bankWords({ name: "Example Bank", last4: "6789" })).toBe(
      "Example Bank ending 6789",
    );
    expect(bankWords({ last4: "6789" })).toBe("Account ending 6789");
    expect(bankWords({ name: "Example Bank" })).toBe("Example Bank");
    expect(bankWords(undefined)).toBeUndefined();
    expect(bankWords({})).toBeUndefined();
  });

  it("shows a calendar day as that day", () => {
    expect(dayWords("2026-12-24", "short", 2026)).toBe("Dec 24");
    expect(dayWords("2025-12-24", "short", 2026)).toBe("Dec 24, 2025");
    expect(dayWords("2026-12-24", "long")).toBe("Thursday, December 24");
    expect(dayWords(undefined)).toBe("");
    expect(dayWords("soon")).toBe("");
  });

  it("says when it arrives, or what became of it", () => {
    const arrivalDate = "2026-12-24";
    expect(arrivalWords({ status: "IN_TRANSIT", arrivalDate })).toBe(
      "Expected Thursday, December 24",
    );
    expect(arrivalWords({ status: "PAID", arrivalDate })).toBe(
      "Arrived Thursday, December 24",
    );
    expect(arrivalWords({ status: "FAILED", arrivalDate })).toBe(
      "The bank refused it",
    );
    expect(arrivalWords({ status: "CANCELED" })).toBe("Cancelled");
    expect(arrivalWords({ status: "PENDING" })).toBe("No date yet");
  });

  it("has a word for every status, and for one added later", () => {
    expect(payoutStatusOf({ status: "IN_TRANSIT" }).label).toBe("On its way");
    expect(payoutStatusOf({ status: "FAILED" }).tone).toBe("bad");
    expect(payoutStatusOf({ status: "NEW" as never }).label).toBe("Other");
    expect(payoutStatusOf(undefined).label).toBe("Other");
  });
});

describe("a flagged payment", () => {
  it("shows the backend's sentence as written", () => {
    expect(
      flagWords({
        flagReason: "The order was cancelled before this payment arrived.",
      }),
    ).toBe("The order was cancelled before this payment arrived.");
  });

  it("puts a bare code in words, and says something when there is no reason", () => {
    expect(flagWords({ flagReason: "AMOUNT_MISMATCH" })).toBe(
      "Amount mismatch.",
    );
    expect(flagWords({})).toBe("This payment needs a look.");
  });
});

describe("the worked example", () => {
  const credit = {
    card: "CREDIT" as const,
    feePayer: "CUSTOMER_SERVICE_FEE_AND_SURCHARGE" as const,
  };
  const debit = { ...credit, card: "DEBIT" as const };

  it("is the server's preview for who pays the fees here", () => {
    expect(
      exampleFor([debit, credit], "CUSTOMER_SERVICE_FEE_AND_SURCHARGE"),
    ).toBe(credit);
    expect(exampleFor([debit], "CUSTOMER_SERVICE_FEE_AND_SURCHARGE")).toBe(
      debit,
    );
  });

  it("is left out when the server's preview is for another option", () => {
    expect(
      exampleFor([debit, credit], "CUSTOMER_PLATFORM_FEE"),
    ).toBeUndefined();
    expect(exampleFor(undefined, "RESTAURANT")).toBeUndefined();
  });
});

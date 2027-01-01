import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { CouponResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import {
  checkForm,
  clockIn,
  codeStats,
  discountWords,
  emptyForm,
  endsWords,
  exportWords,
  formOf,
  limitWords,
  momentOf,
  offerWords,
  type PromoForm,
  promoProblem,
  sentence,
  standing,
  termsOf,
  typedAmount,
  typedCount,
  typedPercent,
  type Words,
} from "./promo-rules";

const chicago = "America/Chicago";
const words: Words = {
  currency: "USD",
  timeZone: chicago,
  itemName: (id) => ({ momo: "Chicken momo", roti: "Sel roti" })[id],
  categoryName: (id) => ({ mains: "Mains" })[id],
  locationName: (id) => ({ down: "Downtown", river: "Riverside" })[id],
};
const now = new Date("2026-12-10T18:00:00Z");
const form = (patch: Partial<PromoForm> = {}): PromoForm => ({
  ...emptyForm(now, chicago),
  code: "welcome10",
  percentOff: "10",
  ...patch,
});
const problem = (code: string, status = 422) =>
  new ApiProblem({ code, title: "x", status }, new Response(null, { status }));

describe("dates in the restaurant's time zone", () => {
  it("reads a moment on the zone's clock and back", () => {
    expect(clockIn(new Date("2026-12-11T05:30:00Z"), chicago)).toEqual({
      date: "2026-12-10",
      time: "23:30",
    });
    expect(momentOf("2026-12-10", "23:30", chicago)?.toISOString()).toBe(
      "2026-12-11T05:30:00.000Z",
    );
  });

  it("follows the clock change, and zones off the hour", () => {
    expect(momentOf("2026-07-01", "00:00", chicago)?.toISOString()).toBe(
      "2026-07-01T05:00:00.000Z",
    );
    expect(
      momentOf("2026-12-31", "23:59", "Asia/Kathmandu")?.toISOString(),
    ).toBe("2026-12-31T18:14:00.000Z");
    expect(momentOf("", "10:00", chicago)).toBeUndefined();
    expect(momentOf("2026-12-31", "", chicago)).toBeUndefined();
  });

  it("starts a new code today, at midnight, with no end", () => {
    const fresh = emptyForm(new Date("2026-12-11T03:00:00Z"), chicago);
    expect(fresh.startDate).toBe("2026-12-10");
    expect(fresh.startTime).toBe("00:00");
    expect(fresh.endDate).toBe("");
  });
});

describe("typed values", () => {
  it("takes amounts, shares and counts as people type them", () => {
    expect(typedAmount("$5")).toBe("5.00");
    expect(typedAmount("5.5")).toBe("5.50");
    expect(typedAmount("5.555")).toBeUndefined();
    expect(typedAmount("five")).toBeUndefined();
    expect(typedPercent("12.5%")).toBe("12.5");
    expect(typedPercent("100")).toBe("100");
    expect(typedPercent("0")).toBeUndefined();
    expect(typedPercent("101")).toBeUndefined();
    expect(typedCount("3")).toBe(3);
    expect(typedCount("0")).toBeUndefined();
    expect(typedCount("1.5")).toBeUndefined();
  });
});

describe("the form for each kind", () => {
  it("sends a percent code with only its own fields", () => {
    const { request, errors } = checkForm(
      form({ amountOff: "5", minimumSpend: "30", freeItemId: "momo" }),
      chicago,
    );
    expect(errors).toEqual({});
    expect(request).toEqual({
      code: "welcome10",
      type: "PERCENTAGE",
      percentOff: "10",
      validFrom: "2026-12-10T06:00:00.000Z",
      firstOrderOnly: false,
      locationIds: [],
      itemIds: [],
      categoryIds: [],
      customerIds: [],
    });
  });

  it("sends an amount-off code", () => {
    const { request } = checkForm(
      form({ kind: "FIXED_AMOUNT", amountOff: "5", maximumDiscount: "3" }),
      chicago,
    );
    expect(request).toMatchObject({ type: "FIXED_AMOUNT", amountOff: "5.00" });
    expect(request).not.toHaveProperty("percentOff");
    // A cap means nothing on a set amount, so it is not sent.
    expect(request).not.toHaveProperty("maximumDiscount");
  });

  it("sends a spend-and-save code, and refuses more off than the spend", () => {
    const good = checkForm(
      form({ kind: "SPEND_X_GET_Y", amountOff: "5", minimumSpend: "30" }),
      chicago,
    );
    expect(good.request).toMatchObject({
      type: "SPEND_X_GET_Y",
      amountOff: "5.00",
      minimumSpend: "30.00",
    });
    const bad = checkForm(
      form({ kind: "SPEND_X_GET_Y", amountOff: "40", minimumSpend: "30" }),
      chicago,
    );
    expect(bad.request).toBeUndefined();
    expect(bad.errors.amountOff).toMatch(/cannot be more than the spend/);
    expect(
      checkForm(form({ kind: "SPEND_X_GET_Y", amountOff: "5" }), chicago).errors
        .minimumSpend,
    ).toBeDefined();
  });

  it("sends a free-item code with its cap", () => {
    const { request } = checkForm(
      form({ kind: "FREE_ITEM", freeItemId: "roti", maximumDiscount: "4" }),
      chicago,
    );
    expect(request).toMatchObject({
      type: "FREE_ITEM",
      freeItemId: "roti",
      maximumDiscount: "4.00",
    });
    expect(
      checkForm(form({ kind: "FREE_ITEM" }), chicago).errors.freeItemId,
    ).toBe("Choose the item that is free.");
  });

  it("refuses what the backend would refuse", () => {
    const { errors, request } = checkForm(
      form({
        code: "two words",
        percentOff: "0",
        maximumDiscount: "0",
        minimumOrder: "x",
        endDate: "2026-12-09",
        maxUses: "0",
        maxUsesPerCustomer: "1.5",
      }),
      chicago,
    );
    expect(request).toBeUndefined();
    expect(Object.keys(errors).sort()).toEqual([
      "code",
      "endDate",
      "maxUses",
      "maxUsesPerCustomer",
      "maximumDiscount",
      "minimumOrder",
      "percentOff",
    ]);
    expect(checkForm(form({ code: "" }), chicago).errors.code).toBeDefined();
  });

  it("covers every limit", () => {
    const { request } = checkForm(
      form({
        description: " Winter push ",
        minimumOrder: "20",
        endDate: "2026-12-31",
        endTime: "23:59",
        maxUses: "100",
        maxUsesPerCustomer: "1",
        firstOrderOnly: true,
        locationIds: ["down"],
        itemIds: ["momo"],
        categoryIds: ["mains"],
        customerIds: ["guest-1"],
      }),
      chicago,
    );
    expect(request).toMatchObject({
      description: "Winter push",
      minimumOrder: "20.00",
      validUntil: "2027-01-01T05:59:00.000Z",
      maxUses: 100,
      maxUsesPerCustomer: 1,
      firstOrderOnly: true,
      locationIds: ["down"],
      itemIds: ["momo"],
      categoryIds: ["mains"],
      customerIds: ["guest-1"],
    });
    expect(
      checkForm(form({ maxUses: "2", maxUsesPerCustomer: "3" }), chicago).errors
        .maxUsesPerCustomer,
    ).toBeDefined();
  });

  it("shows a saved code as it was typed", () => {
    const saved: CouponResponse = {
      code: "MOMO5",
      type: "SPEND_X_GET_Y",
      amountOff: "5.00",
      minimumSpend: "30.00",
      validFrom: "2026-12-01T06:00:00Z",
      validUntil: "2027-01-01T05:59:00Z",
      maxUses: 50,
      locationIds: ["down"],
    };
    const shown = formOf(saved, chicago);
    expect(shown).toMatchObject({
      code: "MOMO5",
      kind: "SPEND_X_GET_Y",
      amountOff: "5.00",
      startDate: "2026-12-01",
      startTime: "00:00",
      endDate: "2026-12-31",
      endTime: "23:59",
      maxUses: "50",
      maxUsesPerCustomer: "",
      locationIds: ["down"],
    });
    // Saving it unchanged sends the same terms back.
    expect(checkForm(shown, chicago).request).toMatchObject({
      validFrom: "2026-12-01T06:00:00.000Z",
      validUntil: "2027-01-01T05:59:00.000Z",
      amountOff: "5.00",
      minimumSpend: "30.00",
      maxUses: 50,
    });
  });
});

describe("the offer in words", () => {
  const terms = (patch: Partial<PromoForm>) => {
    const { request } = checkForm(form(patch), chicago);
    if (!request) throw new Error("the form is not valid");
    return request;
  };

  it("says each kind", () => {
    expect(offerWords(terms({}), words)).toBe("10% off the order");
    expect(offerWords(terms({ maximumDiscount: "8" }), words)).toBe(
      "10% off the order, up to $8.00",
    );
    expect(
      offerWords(terms({ kind: "FIXED_AMOUNT", amountOff: "5" }), words),
    ).toBe("$5.00 off the order");
    expect(
      offerWords(
        terms({ kind: "SPEND_X_GET_Y", amountOff: "5", minimumSpend: "30" }),
        words,
      ),
    ).toBe("$5.00 off when the order comes to $30.00 or more");
    expect(
      offerWords(terms({ kind: "FREE_ITEM", freeItemId: "roti" }), words),
    ).toBe("A free Sel roti when it is in the order");
  });

  it("names what a limited code is for", () => {
    expect(offerWords(terms({ itemIds: ["momo"] }), words)).toBe(
      "10% off Chicken momo",
    );
    expect(
      offerWords(terms({ itemIds: ["momo"], categoryIds: ["mains"] }), words),
    ).toBe("10% off Chicken momo and everything in Mains");
    expect(offerWords(terms({ itemIds: ["gone", "momo"] }), words)).toBe(
      "10% off 2 items",
    );
  });

  it("lists the limits", () => {
    expect(
      limitWords(
        terms({
          firstOrderOnly: true,
          minimumOrder: "20",
          locationIds: ["down", "river"],
          maxUsesPerCustomer: "1",
          maxUses: "1000",
          customerIds: ["a", "b"],
        }),
        words,
      ),
    ).toEqual([
      "First order only",
      "Orders of $20.00 or more",
      "At Downtown and Riverside only",
      "For 2 chosen guests",
      "Once per guest",
      "1,000 uses in all",
    ]);
    expect(limitWords(terms({}), words)).toEqual([]);
  });

  it("sums the whole offer up in one sentence", () => {
    // A day of this year is written without its year, so the year stands still.
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-12-27T18:00:00Z"),
    });
    onTestFinished(() => void vi.useRealTimers());
    const whole = terms({ firstOrderOnly: true, endDate: "2026-12-31" });
    expect(sentence(whole.code, whole, words)).toBe(
      "Guests who type WELCOME10 get 10% off the order. First order only. From Dec 10, 12:00 AM until Dec 31, 11:59 PM.",
    );
    const open = terms({ kind: "FREE_ITEM", freeItemId: "roti" });
    expect(sentence(open.code, open, words)).toMatch(
      /get a free Sel roti when it is in the order\. From Dec 10, 12:00 AM, with no end date\.$/,
    );
  });
});

describe("where a code stands", () => {
  const code = (patch: CouponResponse): CouponResponse => ({
    code: "X",
    type: "PERCENTAGE",
    validFrom: "2026-12-01T06:00:00Z",
    ...patch,
  });

  it("is on, not started, ended, spent or switched off", () => {
    expect(standing(code({}), now)).toBe("on");
    expect(standing(code({ validFrom: "2027-01-02T06:00:00Z" }), now)).toBe(
      "soon",
    );
    expect(standing(code({ validUntil: "2026-12-05T06:00:00Z" }), now)).toBe(
      "ended",
    );
    expect(standing(code({ maxUses: 3, usesCount: 3 }), now)).toBe("spent");
    expect(standing(code({ archivedAt: "2026-12-02T06:00:00Z" }), now)).toBe(
      "off",
    );
  });

  it("says when it ends, in the restaurant's zone", () => {
    expect(endsWords(code({}), now, chicago)).toBe("No end date");
    // 05:59 UTC on Jan 1 is still Dec 31 in Chicago.
    expect(
      endsWords(code({ validUntil: "2027-01-01T05:59:00Z" }), now, chicago),
    ).toBe("Dec 31");
    expect(
      endsWords(code({ validUntil: "2026-10-25T04:00:00Z" }), now, chicago),
    ).toBe("Ended Oct 24");
    expect(
      endsWords(code({ validFrom: "2027-01-02T06:00:00Z" }), now, chicago),
    ).toBe("Starts Jan 2, 2027");
  });

  it("reads saved terms for the sentence", () => {
    expect(offerWords(termsOf(code({ percentOff: "15.00" })), words)).toBe(
      "15% off the order",
    );
  });
});

describe("a code's numbers", () => {
  it("takes what the server sends and nothing else", () => {
    expect(
      codeStats({
        held: 1,
        used: 12,
        released: 2,
        discounts: [{ amount: 118, currency: "USD" }, { bad: true }],
      }),
    ).toEqual({
      held: 1,
      used: 12,
      released: 2,
      discounts: [{ amount: "118", currency: "USD" }],
    });
    expect(codeStats({ activeMembers: 3 })).toBeUndefined();
    expect(codeStats(undefined)).toBeUndefined();
  });

  it("says the discounts, one total per currency", () => {
    const stats = { held: 0, used: 0, released: 0, discounts: [] };
    expect(discountWords(stats)).toBe("None yet");
    expect(
      discountWords({
        ...stats,
        discounts: [
          { amount: "118.00", currency: "USD" },
          { amount: "20.00", currency: "EUR" },
        ],
      }),
    ).toBe("$118.00 and €20.00");
  });

  it("says when the export stops at 10,000 uses", () => {
    const stats = { held: 10, used: 12_000, released: 5, discounts: [] };
    expect(exportWords(stats)).toBe(
      "The file stops at 10,000 uses: it has the newest 10,000 of this code’s 12,015.",
    );
    expect(exportWords({ ...stats, used: 40 })).toMatch(
      /stops at the newest 10,000 uses\.$/,
    );
    expect(exportWords(undefined)).toMatch(/one row for each use/);
  });
});

describe("the backend's refusals", () => {
  it("has its own words for each", () => {
    expect(promoProblem(problem("COUPON_CODE_TAKEN", 409))).toMatch(
      /Another code already has this name/,
    );
    expect(promoProblem(problem("COUPON_TARGET_NOT_FOUND"))).toMatch(
      /no longer exists/,
    );
    expect(promoProblem(problem("COUPON_TERMS_INVALID"))).toMatch(
      /do not fit this kind of code/,
    );
    expect(promoProblem(new Error("offline"))).toMatch(/could not reach/);
  });
});

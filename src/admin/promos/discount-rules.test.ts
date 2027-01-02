import { describe, expect, it } from "vitest";
import {
  checkDiscount,
  type DiscountForm,
  dealWords,
  discountForm,
  emptyDiscount,
  whenWords,
  whereWords,
} from "./discount-rules";

const words = {
  currency: "USD",
  timeZone: "America/New_York",
  itemName: (id: string) => ({ i1: "Momo", i2: "Cola" })[id],
  categoryName: (id: string) => ({ c1: "Drinks" })[id],
  locationName: (id: string) => ({ loc: "Downtown" })[id],
};
const form = (given: Partial<DiscountForm>): DiscountForm => ({
  ...emptyDiscount,
  name: "Deal",
  ...given,
});
const said = (given: Partial<DiscountForm>) => {
  const { request, errors } = checkDiscount(form(given));
  expect(errors).toEqual({});
  if (!request) throw new Error("no request");
  return dealWords(request, words);
};

describe("the words for a discount", () => {
  it.each([
    [{ percentOff: "10" }, "10% off the order"],
    [
      { percentOff: "10", minimumSpend: "30", maximumDiscount: "8" },
      "10% off the order, up to $8.00 when the order is $30.00 or more",
    ],
    [
      { percentOff: "20", wholeOrder: false, categoryIds: ["c1"] },
      "20% off all Drinks",
    ],
    [
      { kind: "AMOUNT_OFF", amountOff: "5", minimumSpend: "40" },
      "$5.00 off the order when the order is $40.00 or more",
    ],
    [
      {
        kind: "AMOUNT_OFF",
        amountOff: "1",
        wholeOrder: false,
        itemIds: ["i2"],
      },
      "$1.00 off each of Cola",
    ],
    [
      { kind: "FREE_ITEM", freeItemId: "i2", minimumSpend: "25" },
      "Free Cola when the order is $25.00 or more",
    ],
    [{ kind: "BUY_X_GET_Y", itemIds: ["i1"] }, "Buy 1 of Momo, get 1 free"],
    [
      {
        kind: "BUY_X_GET_Y",
        itemIds: ["i1"],
        buyQuantity: "2",
        sameItems: false,
        getCategoryIds: ["c1"],
        deal: "PERCENT",
        percentOff: "50",
      },
      "Buy 2 of Momo, get 1 of all Drinks 50% off",
    ],
  ] as [Partial<DiscountForm>, string][])("%j", (given, text) => {
    expect(said(given)).toBe(text);
  });

  it("says when it runs", () => {
    const when = (given: Partial<DiscountForm>) => {
      const { request } = checkDiscount(form({ percentOff: "10", ...given }));
      return request && whenWords(request);
    };
    expect(when({})).toBe("Always");
    expect(
      when({
        days: ["MONDAY", "TUESDAY", "WEDNESDAY"],
        allDay: false,
        startsAt: "16:00",
        endsAt: "18:00",
      }),
    ).toBe("Mon to Wed, 4:00 PM to 6:00 PM");
    expect(when({ days: ["MONDAY", "FRIDAY"], endsOn: "2027-01-31" })).toBe(
      "Mon, Fri, until Jan 31, 2027",
    );
    expect(when({ startsOn: "2027-02-01" })).toBe("From Feb 1, 2027");
    expect(when({ startsOn: "2027-02-01", endsOn: "2027-02-14" })).toBe(
      "Feb 1, 2027 to Feb 14, 2027",
    );
  });

  it("says where it runs", () => {
    const { request } = checkDiscount(
      form({
        kind: "BUY_X_GET_Y",
        itemIds: ["i1"],
        maxPerOrder: "2",
        onTill: false,
        locationIds: ["loc"],
      }),
    );
    expect(request && whereWords(request, words)).toEqual([
      "Website only",
      "At Downtown",
      "Up to 2 per order",
    ]);
  });
});

describe("the form", () => {
  it("sends only what the type takes", () => {
    expect(
      checkDiscount(
        form({
          kind: "BUY_X_GET_Y",
          itemIds: ["i1"],
          // Left from another type.
          minimumSpend: "30",
          maximumDiscount: "3",
          amountOff: "2",
        }),
      ).request,
    ).toEqual({
      name: "Deal",
      type: "BUY_X_GET_Y",
      percentOff: "100",
      buyQuantity: 1,
      getQuantity: 1,
      itemIds: ["i1"],
      categoryIds: [],
      onWebsite: true,
      onTill: true,
      locationIds: [],
    });
  });

  it.each([
    [{ name: " " }, "name"],
    [{ percentOff: "0" }, "percentOff"],
    [{ percentOff: "101" }, "percentOff"],
    [{ kind: "AMOUNT_OFF" }, "amountOff"],
    [{ minimumSpend: "lots" }, "minimumSpend"],
    [{ wholeOrder: false }, "itemIds"],
    [{ kind: "FREE_ITEM" }, "freeItemId"],
    [{ kind: "BUY_X_GET_Y", sameItems: false }, "getItemIds"],
    [{ kind: "BUY_X_GET_Y", buyQuantity: "51" }, "buyQuantity"],
    [{ kind: "BUY_X_GET_Y", getQuantity: "0" }, "getQuantity"],
    [{ kind: "BUY_X_GET_Y", maxPerOrder: "x" }, "maxPerOrder"],
    [{ allDay: false, endsAt: "18:00" }, "startsAt"],
    [{ allDay: false, startsAt: "18:00", endsAt: "18:00" }, "endsAt"],
    [{ startsOn: "2027-02-02", endsOn: "2027-02-01" }, "endsOn"],
    [{ onWebsite: false, onTill: false }, "onTill"],
  ] as [Partial<DiscountForm>, keyof DiscountForm][])(
    "refuses %j",
    (given, field) => {
      const { request, errors } = checkDiscount(
        form({ percentOff: "10", ...given }),
      );
      expect(request).toBeUndefined();
      expect(errors[field]).toBeTruthy();
    },
  );

  it("opens a saved discount as it was typed", () => {
    const typed = form({
      kind: "BUY_X_GET_Y",
      itemIds: ["i1"],
      sameItems: false,
      getItemIds: ["i2"],
      deal: "AMOUNT",
      amountOff: "1.50",
      wholeOrder: false,
      days: ["FRIDAY", "SATURDAY"],
      allDay: false,
      startsAt: "22:00",
      endsAt: "02:00",
      endsOn: "2027-03-01",
    });
    const { request } = checkDiscount(typed);
    expect(
      discountForm({
        ...request,
        startsAt: "22:00:00",
        endsAt: "02:00:00",
        id: "d1",
        version: 0,
      }),
    ).toEqual(typed);
  });
});

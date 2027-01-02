import { describe, expect, it } from "vitest";
import type { Location } from "@/api/generated/model";
import { fittingPlan, readPlan } from "./order-plan";
import {
  orderDays,
  requestedLabel,
  soonLine,
  takesLaterOrders,
} from "./order-times";

describe("the order plan", () => {
  it("is a pickup, as soon as possible, when nothing is kept or it is damaged", () => {
    expect(readPlan(null)).toEqual({ fulfillment: "PICKUP" });
    expect(readPlan("{")).toEqual({ fulfillment: "PICKUP" });
    expect(readPlan('{"fulfillment":"DRONE"}')).toEqual({
      fulfillment: "PICKUP",
    });
    expect(
      readPlan('{"fulfillment":"DELIVERY","requestedTime":"tomorrow"}'),
    ).toEqual({ fulfillment: "PICKUP" });
  });

  it("keeps a delivery and a time the backend offered", () => {
    const kept = {
      fulfillment: "DELIVERY",
      requestedTime: "2026-03-14T23:30:00Z",
    };
    expect(readPlan(JSON.stringify(kept))).toEqual(kept);
  });

  it("fits what the location offers", () => {
    const delivery = { fulfillment: "DELIVERY" } as const;
    const pickup = { fulfillment: "PICKUP" } as const;
    expect(
      fittingPlan(delivery, { pickup: true, delivery: false, later: true }),
    ).toEqual(pickup);
    expect(
      fittingPlan(pickup, { pickup: false, delivery: true, later: true }),
    ).toEqual(delivery);
    expect(
      fittingPlan(delivery, { pickup: true, delivery: true, later: true }),
    ).toBe(delivery);
  });
});

describe("a time kept from earlier", () => {
  const kept = {
    fulfillment: "PICKUP",
    requestedTime: "2026-03-14T23:30:00Z",
    couponCode: "MOMO",
  } as const;
  const before = Date.parse("2026-03-14T23:00:00Z");
  const offers = { pickup: true, delivery: true, later: true };

  it("stays while it is to come and the location takes later orders", () => {
    expect(fittingPlan(kept, offers, before)).toBe(kept);
  });

  it("goes once it has passed, and nothing else with it", () => {
    const after = Date.parse("2026-03-14T23:30:00Z");
    expect(fittingPlan(kept, offers, after)).toEqual({
      fulfillment: "PICKUP",
      couponCode: "MOMO",
    });
  });

  it("goes where the location takes no later orders any more", () => {
    expect(fittingPlan(kept, { ...offers, later: false }, before)).toEqual({
      fulfillment: "PICKUP",
      couponCode: "MOMO",
    });
  });
});

describe("order times", () => {
  const location: Location = {
    timeZone: "America/Chicago",
    preparationMinutes: 25,
    pickupPreparationMinutes: 20,
    scheduledOrders: { enabled: true, daysAhead: 2 },
  };
  const now = new Date("2026-03-14T18:00:00Z");

  it("offers a later time only where the location takes scheduled orders", () => {
    expect(takesLaterOrders(location)).toBe(true);
    expect(takesLaterOrders({ scheduledOrders: { enabled: false } })).toBe(
      false,
    );
    expect(takesLaterOrders(undefined)).toBe(false);
  });

  it("lists today and the days ahead, never past the backend's last day", () => {
    expect(orderDays(location, now)).toEqual([
      "2026-03-14",
      "2026-03-15",
      "2026-03-16",
    ]);
    expect(orderDays(location, now, "2026-03-15")).toEqual([
      "2026-03-14",
      "2026-03-15",
    ]);
    expect(orderDays({ timeZone: "America/Chicago" }, now)).toEqual([
      "2026-03-14",
    ]);
  });

  it("names a requested time where the restaurant is", () => {
    expect(requestedLabel("2026-03-14T23:30:00Z", "America/Chicago", now)).toBe(
      "Today, 6:30 pm",
    );
    expect(requestedLabel("2026-03-15T17:00:00Z", "America/Chicago", now)).toBe(
      "Tomorrow, 12:00 pm",
    );
  });

  it("says how long as soon as possible takes, from the location's minutes", () => {
    expect(soonLine(location, "PICKUP")).toBe("Ready in about 20 minutes");
    expect(soonLine(location, "DELIVERY")).toBe(
      "Leaves the kitchen in about 25 minutes",
    );
    expect(soonLine({}, "PICKUP")).toBeUndefined();
  });
});

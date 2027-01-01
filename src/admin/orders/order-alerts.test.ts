import { beforeEach, describe, expect, it } from "vitest";
import type { PrinterResponse } from "@/api/generated/model";
import {
  newOrderIds,
  pausedUntil,
  pauseUntil,
  printerLine,
  printsEachTicket,
  takeUnrung,
  titleWithCount,
  untilWords,
} from "./order-alerts";

beforeEach(() => localStorage.clear());

describe("new orders", () => {
  it("are the ones the kitchen has not started on", () => {
    expect(
      newOrderIds([
        { id: "a", status: "CONFIRMED" },
        { id: "b", status: "PREPARING" },
        { id: "c", status: "PENDING" },
        { status: "CONFIRMED" },
      ]),
    ).toEqual(["a", "c"]);
  });

  it("show as a count in front of the tab's title, once", () => {
    expect(titleWithCount("Orders · Demo", 2)).toBe("(2) Orders · Demo");
    expect(titleWithCount("(2) Orders · Demo", 3)).toBe("(3) Orders · Demo");
    expect(titleWithCount("(3) Orders · Demo", 0)).toBe("Orders · Demo");
  });

  it("are each taken by one tab only", () => {
    expect(takeUnrung(["a", "b"], localStorage)).toEqual(["a", "b"]);
    // Another tab, sharing the storage, sees the same orders a moment later.
    expect(takeUnrung(["a", "b"], localStorage)).toEqual([]);
    expect(takeUnrung(["b", "c"], localStorage)).toEqual(["c"]);
  });

  it("still sound when what was written down cannot be read", () => {
    localStorage.setItem("dp-orders-rung", "{not json");
    expect(takeUnrung(["a"], localStorage)).toEqual(["a"]);
  });
});

describe("a pause", () => {
  const now = new Date("2026-07-01T23:10:00Z"); // 6:10 pm in Chicago
  const chicago = { timeZone: "America/Chicago" };

  it("ends 30 minutes or an hour from now", () => {
    expect(pauseUntil("30m", now, chicago).toISOString()).toBe(
      "2026-07-01T23:40:00.000Z",
    );
    expect(pauseUntil("1h", now, chicago).toISOString()).toBe(
      "2026-07-02T00:10:00.000Z",
    );
  });

  it("for the rest of today ends at tonight's closing time", () => {
    expect(
      pauseUntil("today", now, {
        ...chicago,
        openNow: true,
        nextClosing: "2026-07-02T03:00:00Z",
      }).toISOString(),
    ).toBe("2026-07-02T03:00:00.000Z");
  });

  it("for the rest of today ends at the location's midnight when no closing time is known", () => {
    expect(pauseUntil("today", now, chicago).toISOString()).toBe(
      "2026-07-02T05:00:00.000Z",
    );
    // Open around the clock: the backend sends no closing time.
    expect(
      pauseUntil("today", now, { ...chicago, openNow: true }).toISOString(),
    ).toBe("2026-07-02T05:00:00.000Z");
    // A closed location's next closing is another day's.
    expect(
      pauseUntil("today", now, {
        ...chicago,
        openNow: false,
        nextClosing: "2026-07-03T03:00:00Z",
      }).toISOString(),
    ).toBe("2026-07-02T05:00:00.000Z");
    // A zone the browser does not know falls back to the device's midnight.
    expect(
      pauseUntil("today", now, { timeZone: "Not/AZone" }).getTime(),
    ).toBeGreaterThan(now.getTime());
  });

  it("counts only while its end is still to come", () => {
    expect(pausedUntil("2026-07-01T23:40:00Z", now.getTime())).toEqual(
      new Date("2026-07-01T23:40:00Z"),
    );
    expect(pausedUntil("2026-07-01T23:00:00Z", now.getTime())).toBeUndefined();
    expect(pausedUntil(undefined, now.getTime())).toBeUndefined();
  });

  it("says its end in the location's time, with the day when it is far off", () => {
    expect(
      untilWords(
        new Date("2026-07-01T23:40:00Z"),
        now.getTime(),
        "America/Chicago",
      ),
    ).toMatch(/^6:40\sPM$/);
    expect(
      untilWords(
        new Date("2026-07-04T05:00:00Z"),
        now.getTime(),
        "America/Chicago",
      ),
    ).toMatch(/^Sat,? 12:00\sAM$/);
  });
});

describe("the printer line", () => {
  const kitchen = { role: "KITCHEN" as const, online: true, problems: [] };

  it("says the kitchen printer is online, and that tickets print by themselves when they do", () => {
    expect(printerLine([kitchen], true)).toEqual({
      text: "kitchen printer online, a ticket prints for each one",
      trouble: false,
    });
    expect(printerLine([kitchen, kitchen]).text).toBe(
      "kitchen printers online",
    );
  });

  it("says a ticket prints only where one does", () => {
    const line = (printers: PrinterResponse[]) =>
      printerLine(printers, true).text;
    const receipts = { ...kitchen, role: "RECEIPT" as const };
    // A location's only printer prints everything, whatever it is for.
    expect(line([receipts])).toContain("a ticket prints for each one");
    // With more than one, a ticket goes to the kitchen's printers alone, and
    // to none that is not set up yet.
    expect(line([receipts, receipts])).toBe("kitchen printers online");
    expect(line([{ ...kitchen, claimed: false }, receipts])).toBe(
      "kitchen printer online",
    );
    expect(line([{ ...kitchen, claimed: true }, receipts])).toContain(
      "a ticket prints for each one",
    );
  });

  it("reads from the settings whether each order prints a ticket", () => {
    const prints = (autoPrint: "OFF" | "ON_PLACED", kitchenCopies: number) =>
      printsEachTicket({ autoPrint, kitchenCopies });
    expect(prints("ON_PLACED", 1)).toBe(true);
    expect(prints("ON_PLACED", 0)).toBe(false);
    expect(prints("OFF", 1)).toBe(false);
  });

  it("gives the cause of trouble", () => {
    expect(
      printerLine([{ ...kitchen, problems: ["OUT_OF_PAPER", "COVER_OPEN"] }]),
    ).toMatchObject({
      text: "kitchen printer is out of paper and has its cover open",
      trouble: true,
    });
    expect(printerLine([{ ...kitchen, online: false }]).text).toBe(
      "kitchen printer is offline: check its power and network",
    );
  });

  it("names the printer where there are several, and leaves the counter's out", () => {
    expect(
      printerLine([
        { ...kitchen, name: "Grill" },
        { ...kitchen, name: "Fryer", online: false },
        { role: "RECEIPT", name: "Counter", online: false },
      ]).text,
    ).toBe("kitchen printer “Fryer” is offline: check its power and network");
    expect(
      printerLine([kitchen, { role: "RECEIPT", online: false }]).trouble,
    ).toBe(false);
  });

  it("says so when there is no printer", () => {
    expect(printerLine([])).toEqual({
      text: "no kitchen printer is set up",
      trouble: false,
    });
  });
});

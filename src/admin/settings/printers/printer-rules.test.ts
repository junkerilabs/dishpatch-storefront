import { describe, expect, it } from "vitest";
import type { PrinterResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import {
  agoWords,
  autoPrintNote,
  claimCode,
  copiesWarning,
  newPrinterSchema,
  printerProblem,
  printerState,
  receiptSections,
  settingsDocument,
  settingsValues,
} from "./printer-rules";

const now = Date.parse("2026-12-27T18:00:00Z");
const printer = (more: Partial<PrinterResponse>): PrinterResponse => ({
  id: "p",
  name: "Kitchen",
  role: "KITCHEN",
  claimed: true,
  online: true,
  lastSeenAt: "2026-12-27T17:59:40Z",
  problems: [],
  ...more,
});
const problem = (status: number, code: string) =>
  new ApiProblem({ code } as never, new Response(null, { status }));

describe("how long ago", () => {
  it("counts in whole minutes, hours and days", () => {
    const sinceMinutes = (minutes: number) =>
      agoWords(new Date(now - minutes * 60_000).toISOString(), now);
    expect(sinceMinutes(0)).toBe("less than a minute");
    expect(sinceMinutes(1)).toBe("1 minute");
    expect(sinceMinutes(59)).toBe("59 minutes");
    expect(sinceMinutes(60)).toBe("1 hour");
    expect(sinceMinutes(125)).toBe("2 hours");
    expect(sinceMinutes(47 * 60)).toBe("47 hours");
    expect(sinceMinutes(3 * 24 * 60)).toBe("3 days");
  });

  it("says nothing without a time", () => {
    expect(agoWords(undefined, now)).toBeUndefined();
    expect(agoWords("not a time", now)).toBeUndefined();
  });
});

describe("whether a printer can print", () => {
  it("is online, with when it was last heard from and how", () => {
    const state = printerState(
      printer({ connection: "WIFI" }),
      now,
      "America/Chicago",
    );
    expect(state).toMatchObject({ tone: "ok", label: "Online", troubles: [] });
    expect(state.line).toBe("Last heard from at 11:59 AM, by Wi-Fi");
  });

  it("is offline, with how long and what to check", () => {
    const state = printerState(
      printer({ online: false, lastSeenAt: "2026-12-27T15:55:00Z" }),
      now,
    );
    expect(state).toMatchObject({ tone: "bad", label: "Offline" });
    expect(state.line).toBe(
      "No contact for 2 hours. Check the power and the network cable.",
    );
    expect(state.troubles.map((one) => one.id)).toEqual(["OFFLINE"]);
  });

  it("waits for a printer that was only just set up, with no trouble to fix", () => {
    const state = printerState(
      printer({ online: false, lastSeenAt: undefined }),
      now,
    );
    expect(state).toMatchObject({ tone: "warn", troubles: [] });
    expect(state.line).toMatch(/^It has not reported in yet\./);
    expect(state.line).toMatch(/check the power and the network cable\.$/);
  });

  it.each([
    ["OUT_OF_PAPER", "Out of paper", /new roll/],
    ["COVER_OPEN", "Cover open", /Close the cover/],
    ["OVERHEATED", "Too hot", /cooled/],
    ["CUTTER_ERROR", "Cutter stuck", /jammed paper/],
    ["OTHER_ERROR", "Printer fault", /off and on again/],
  ] as const)("says what to do about %s", (id, label, advice) => {
    const state = printerState(printer({ problems: [id] }), now);
    expect(state).toMatchObject({ tone: "bad", label });
    expect(state.line).toMatch(advice);
    expect(state.troubles).toHaveLength(1);
  });

  it("reads a trouble this build does not know as a fault", () => {
    const state = printerState(
      printer({ problems: ["ON_FIRE" as never] }),
      now,
    );
    expect(state.label).toBe("Printer fault");
  });

  it("lists every trouble when there are several", () => {
    const state = printerState(
      printer({ problems: ["COVER_OPEN", "OUT_OF_PAPER"] }),
      now,
    );
    expect(state.label).toBe("Cover open");
    expect(state.line).toMatch(/Cover open\..*Out of paper\./);
  });

  it("is not set up until its code has been typed in", () => {
    const state = printerState(printer({ claimed: false, online: true }), now);
    expect(state).toMatchObject({
      tone: "warn",
      label: "Not set up",
      setUp: false,
    });
  });
});

describe("a new printer", () => {
  const parse = (cpuId: string, name = "Kitchen") =>
    newPrinterSchema.safeParse({ cpuId, name, role: "KITCHEN" });

  it("takes a CPU ID and trims what was typed", () => {
    const result = parse(" 60A44C3B0F12 ", " Kitchen ");
    expect(result.success && result.data).toMatchObject({
      cpuId: "60A44C3B0F12",
      name: "Kitchen",
    });
  });

  it("refuses an empty one, one with colons, and the printer's name", () => {
    expect(parse("").success).toBe(false);
    expect(parse("60:A4:4C").success).toBe(false);
    expect(parse("Prn60A44C").success).toBe(false);
    expect(parse("60A44C3B0F12", "").success).toBe(false);
  });
});

describe("the code a printer prints", () => {
  it("is eight digits, with or without spaces", () => {
    expect(claimCode("48201937")).toBe("48201937");
    expect(claimCode(" 4820 1937 ")).toBe("48201937");
    expect(claimCode("4820-1937")).toBe("48201937");
  });

  it("is nothing else", () => {
    expect(claimCode("4820193")).toBeUndefined();
    expect(claimCode("482019377")).toBeUndefined();
    expect(claimCode("4820193a")).toBeUndefined();
  });
});

describe("why a printer step was refused", () => {
  it("uses this screen's words for the refusals it knows", () => {
    expect(printerProblem(problem(409, "PRINTER_ALREADY_ADDED"))).toMatch(
      /already added a printer with this CPU ID/,
    );
    expect(printerProblem(problem(422, "PRINTER_CLAIM_CODE_REJECTED"))).toMatch(
      /Print a new code/,
    );
    expect(printerProblem(problem(409, "PRINTER_NOT_CLAIMED"))).toMatch(
      /first login from Coneeko support/,
    );
    expect(printerProblem(problem(409, "PRINTER_USES_OWN_BROKER"))).toMatch(
      /own broker/,
    );
    expect(printerProblem(problem(409, "PRINTING_OFF"))).toMatch(
      /turned off on this server/,
    );
    expect(printerProblem(problem(503, "SERVICE_UNAVAILABLE"))).toMatch(
      /Try again in a minute/,
    );
  });

  it("falls back to the shared words", () => {
    expect(printerProblem(problem(403, "FORBIDDEN"))).toBe(
      "Your role does not allow this.",
    );
  });
});

describe("when a ticket prints", () => {
  it("explains that both choices print together where orders accept themselves", () => {
    for (const choice of ["ON_PLACED", "ON_ACCEPTED"] as const) {
      const note = autoPrintNote(choice, true);
      expect(note?.tone).toBe("info");
      expect(note?.text).toMatch(/print at almost the same moment/);
    }
  });

  it("says what each choice means where staff accept by hand", () => {
    expect(autoPrintNote("ON_PLACED", false)?.text).toMatch(
      /before anyone has accepted/,
    );
    expect(autoPrintNote("ON_ACCEPTED", false)?.text).toMatch(
      /until someone accepts/,
    );
  });

  it("warns that nothing prints by itself when it is off", () => {
    expect(autoPrintNote("OFF", true)).toMatchObject({ tone: "warn" });
    expect(autoPrintNote("OFF", undefined)?.text).toMatch(
      /No ticket prints by itself/,
    );
  });

  it("says nothing until it knows how orders are accepted", () => {
    expect(autoPrintNote("ON_PLACED", undefined)).toBeUndefined();
  });
});

describe("the print settings", () => {
  const saved = {
    autoPrint: "ON_ACCEPTED" as const,
    charset: "ASCII" as const,
    codeTable: 3,
    customerCopies: 2,
    kitchenCopies: 1,
    receipt: {
      headerText: "Order online",
      footerText: "",
      fullCustomerName: true,
      largeItems: true,
      hiddenSections: ["ITEM_PRICES" as const],
    },
  };

  it("fills the form from what was saved", () => {
    expect(settingsValues(saved)).toEqual({
      autoPrint: "ON_ACCEPTED",
      kitchenCopies: 1,
      customerCopies: 2,
      largeItems: true,
      fullCustomerName: true,
      headerText: "Order online",
      footerText: "",
      hiddenSections: ["ITEM_PRICES"],
    });
  });

  it("sends back the two settings it does not show as they came", () => {
    const values = settingsValues(saved);
    const sent = settingsDocument(
      {
        ...values,
        headerText: "  Thanks  ",
        hiddenSections: ["PAYMENT_STAMP", "STORE_PHONE", "NOT_A_SECTION"],
      },
      saved,
    );
    expect(sent.charset).toBe("ASCII");
    expect(sent.codeTable).toBe(3);
    expect(sent.receipt.headerText).toBe("Thanks");
    // In print order, and only sections the backend knows.
    expect(sent.receipt.hiddenSections).toEqual([
      "STORE_PHONE",
      "PAYMENT_STAMP",
    ]);
  });

  it("names every section the backend can leave out", () => {
    expect(receiptSections).toHaveLength(12);
  });

  it("warns when no kitchen ticket would print by itself", () => {
    const values = settingsValues(saved);
    expect(copiesWarning(values)).toBeUndefined();
    expect(copiesWarning({ ...values, kitchenCopies: 0 })).toMatch(
      /kitchen gets no ticket/,
    );
    expect(
      copiesWarning({ ...values, kitchenCopies: 0, customerCopies: 0 }),
    ).toMatch(/nothing prints by itself/);
    expect(
      copiesWarning({ ...values, kitchenCopies: 0, autoPrint: "OFF" }),
    ).toBeUndefined();
  });
});

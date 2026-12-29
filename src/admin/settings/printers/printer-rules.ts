import { z } from "zod";
import type {
  PrinterResponse,
  PrinterSettingsDocument,
  ReceiptDocument,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import type { ChipTone } from "@/components/admin/chip";
import { formatDate } from "@/lib/format";
import { platformName } from "@/lib/platform";
import { problemText } from "../../problems";

// The words and rules of the Printers part of Settings. A printer is added
// by the CPU id on its self-test page, gets its first broker login from the
// platform's support, prints a code once it connects, and takes jobs only
// after someone at the restaurant types that code in.

export type Trouble = {
  /** The backend's name for it, or "OFFLINE" and "NOT_SET_UP". */
  id: string;
  /** Two or three words for the tag. */
  label: string;
  /** What to do about it, as a whole sentence. */
  advice: string;
};

const problems: Record<string, Omit<Trouble, "id">> = {
  OUT_OF_PAPER: {
    label: "Out of paper",
    advice: "Put in a new roll and close the cover.",
  },
  COVER_OPEN: {
    label: "Cover open",
    advice: "Close the cover until it clicks.",
  },
  OVERHEATED: {
    label: "Too hot",
    advice:
      "Leave it for a few minutes. It prints again by itself when it has cooled, so keep it away from the grill and the heat lamps.",
  },
  CUTTER_ERROR: {
    label: "Cutter stuck",
    advice:
      "Switch it off, open the cover and clear any jammed paper, then switch it on again.",
  },
  OTHER_ERROR: {
    label: "Printer fault",
    advice: `Switch it off and on again. If it still shows a fault, contact ${platformName} support.`,
  },
};

/** "5 minutes", "2 hours", "3 days": how long ago, in whole steps. */
export function agoWords(since: string | undefined, now: number) {
  const then = since ? Date.parse(since) : Number.NaN;
  if (Number.isNaN(then)) return undefined;
  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  const count = (n: number, unit: string) =>
    `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (minutes < 1) return "less than a minute";
  if (minutes < 60) return count(minutes, "minute");
  if (minutes < 48 * 60) return count(Math.floor(minutes / 60), "hour");
  return count(Math.floor(minutes / (24 * 60)), "day");
}

const connections: Record<string, string> = {
  ETHERNET: "by network cable",
  WIFI: "by Wi-Fi",
  CELLULAR: "by mobile data",
};

export type PrinterState = {
  tone: ChipTone;
  label: string;
  /** The line under the printer's name. */
  line: string;
  /** Everything wrong with it, each with what to do. Empty when it can print. */
  troubles: Trouble[];
  /** Whether the code it printed has been typed in. */
  setUp: boolean;
};

/** Whether a printer can print, and what to do when it cannot. */
export function printerState(
  printer: PrinterResponse,
  now: number,
  timeZone?: string,
): PrinterState {
  if (!printer.claimed) {
    const trouble = {
      id: "NOT_SET_UP",
      label: "Not set up",
      advice:
        "Finish setting it up: it prints nothing until the code it printed has been typed in.",
    };
    return {
      tone: "warn",
      label: trouble.label,
      line: trouble.advice,
      troubles: [trouble],
      setUp: false,
    };
  }
  // A printer reports every half minute, and nothing it said before its code
  // was typed in counts. So a new one is silent at first, and nothing is wrong.
  if (!printer.online && !printer.lastSeenAt)
    return {
      tone: "warn",
      label: "Waiting for it",
      line: "It has not reported in yet. A new printer does within a minute. If this stays, check the power and the network cable.",
      troubles: [],
      setUp: true,
    };
  if (!printer.online) {
    const ago = agoWords(printer.lastSeenAt, now);
    const trouble = {
      id: "OFFLINE",
      label: "Offline",
      advice: "Check the power and the network cable.",
    };
    return {
      tone: "bad",
      label: trouble.label,
      line: [ago && `No contact for ${ago}.`, trouble.advice]
        .filter(Boolean)
        .join(" "),
      troubles: [trouble],
      setUp: true,
    };
  }
  const troubles = (printer.problems ?? []).map((id) => ({
    id,
    ...(problems[id] ?? problems.OTHER_ERROR),
  }));
  if (troubles.length > 0)
    return {
      tone: "bad",
      label: troubles[0].label,
      line: troubles
        .map((trouble) => `${trouble.label}. ${trouble.advice}`)
        .join(" "),
      troubles,
      setUp: true,
    };
  const seen = formatDate(printer.lastSeenAt, timeZone, {
    hour: "numeric",
    minute: "2-digit",
  });
  const how = connections[printer.connection ?? ""];
  return {
    tone: "ok",
    label: "Online",
    line: [seen ? `Last heard from at ${seen}` : "Connected", how]
      .filter(Boolean)
      .join(", "),
    troubles: [],
    setUp: true,
  };
}

export const roleWords: Record<string, string> = {
  KITCHEN: "Kitchen tickets",
  RECEIPT: "Customer receipts",
};

/** The steps of adding a printer, in order. */
export const addSteps = [
  { id: "plug", label: "Plug it in" },
  { id: "name", label: "Name it" },
  { id: "connect", label: "Connect it" },
  { id: "code", label: "Type the code" },
  { id: "test", label: "Test print" },
] as const;
export type AddStep = (typeof addSteps)[number]["id"];

export const newPrinterSchema = z.object({
  cpuId: z
    .string()
    .trim()
    .min(1, "Type the CPU ID from the printer’s self-test page.")
    .max(64, "A CPU ID has at most 64 characters.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "A CPU ID has only letters, numbers, - and _. Leave out any spaces or colons.",
    )
    .refine((value) => !value.startsWith("Prn"), {
      message:
        "That is the printer’s name, not its CPU ID. The CPU ID is on the self-test page.",
    }),
  name: z
    .string()
    .trim()
    .min(1, "Give the printer a name, such as Kitchen.")
    .max(100, "Use at most 100 characters."),
  role: z.enum(["KITCHEN", "RECEIPT"]),
});
export type NewPrinter = z.infer<typeof newPrinterSchema>;

/** The eight digits a printer prints, with any spaces typed between them. */
export function claimCode(typed: string) {
  const digits = typed.replace(/[\s-]/g, "");
  return /^\d{8}$/.test(digits) ? digits : undefined;
}

/** Why a printer step was refused, in this screen's words. */
export function printerProblem(error: unknown): string {
  if (error instanceof ApiProblem)
    switch (error.code) {
      case "PRINTER_ALREADY_ADDED":
        return "This restaurant has already added a printer with this CPU ID. Look for it in the list of printers.";
      case "PRINTER_CLAIM_CODE_REJECTED":
        return "That code was not accepted. It is wrong, it has run out, or it was tried too often. Print a new code and type that one.";
      case "PRINTER_ALREADY_CLAIMED":
        return "This printer is already set up. Its code is not needed any more.";
      case "PRINTER_NOT_CLAIMED":
        return `This printer is not set up yet. A new printer gets its first login from ${platformName} support; after that, type in the code it prints.`;
      case "PRINTER_USES_OWN_BROKER":
        return "This location prints through your restaurant’s own broker. Make the printer’s account there.";
      case "PRINTING_OFF":
        return `Printing is turned off on this server. Contact ${platformName} support.`;
      case "SERVICE_UNAVAILABLE":
        return "The print service can’t be reached right now. Try again in a minute.";
    }
  return problemText(error);
}

export type AutoPrint = PrinterSettingsDocument["autoPrint"];

export const autoPrintChoices: readonly {
  value: AutoPrint;
  label: string;
  means: string;
}[] = [
  {
    value: "ON_PLACED",
    label: "When the order is placed",
    means: "As soon as a guest has placed and paid for the order.",
  },
  {
    value: "ON_ACCEPTED",
    label: "When the order is accepted",
    means: "Once the order has been accepted.",
  },
  {
    value: "OFF",
    label: "Only when someone presses Print",
    means: "Nothing prints by itself. Staff print from the order.",
  },
];

/**
 * What the two automatic choices mean at this location. Where orders accept
 * themselves, both print at almost the same moment, and the screen says so.
 */
export function autoPrintNote(
  choice: AutoPrint,
  autoAccept: boolean | undefined,
): { tone: "info" | "warn"; text: string } | undefined {
  if (choice === "OFF")
    return {
      tone: "warn",
      text: "No ticket prints by itself. The kitchen sees a new order only on the Orders screen, until someone presses Print on it.",
    };
  if (autoAccept === undefined) return undefined;
  if (autoAccept)
    return {
      tone: "info",
      text: "Orders are accepted by themselves at this location, so “when placed” and “when accepted” print at almost the same moment. Either one works here. They differ only if automatic acceptance is turned off.",
    };
  return choice === "ON_PLACED"
    ? {
        tone: "info",
        text: "Staff accept each order by hand at this location. The ticket prints before anyone has accepted the order, so the kitchen may start an order that is later declined.",
      }
    : {
        tone: "info",
        text: "Staff accept each order by hand at this location. Nothing prints until someone accepts the order on the Orders screen, so keep that screen open.",
      };
}

type Section = NonNullable<ReceiptDocument["hiddenSections"]>[number];

/** The parts of a customer receipt a location can leave out, in print order. */
export const receiptSections: readonly { id: Section; label: string }[] = [
  { id: "STORE_ADDRESS", label: "The restaurant’s address" },
  { id: "STORE_PHONE", label: "The restaurant’s phone number" },
  { id: "PLACED_TIME", label: "When the order was placed" },
  { id: "DUE_TIME", label: "When the order is due" },
  { id: "CUSTOMER_PHONE", label: "The guest’s phone number" },
  {
    id: "DELIVERY_ADDRESS",
    label: "The delivery address and the note for the driver",
  },
  { id: "ITEM_PRICES", label: "Item prices" },
  { id: "ADD_ON_PRICES", label: "Add-on prices on their own lines" },
  { id: "ITEM_NOTES", label: "Notes on items" },
  { id: "ORDER_NOTES", label: "The note for the whole order" },
  {
    id: "TOTALS_BREAKDOWN",
    label: "Subtotal, fees, tax, discount and tip (the total always prints)",
  },
  { id: "PAYMENT_STAMP", label: "The paid or unpaid bar" },
];

export const copyChoices = [0, 1, 2, 3, 4, 5] as const;

export const printSettingsSchema = z.object({
  autoPrint: z.enum(["OFF", "ON_PLACED", "ON_ACCEPTED"]),
  kitchenCopies: z.number().int().min(0).max(5),
  customerCopies: z.number().int().min(0).max(5),
  largeItems: z.boolean(),
  fullCustomerName: z.boolean(),
  headerText: z.string().max(200, "Use at most 200 characters."),
  footerText: z.string().max(200, "Use at most 200 characters."),
  hiddenSections: z.array(z.string()),
});
export type PrintSettingsValues = z.infer<typeof printSettingsSchema>;

/** The form's values from what the backend sent. */
export function settingsValues(
  saved: Partial<PrinterSettingsDocument>,
): PrintSettingsValues {
  return {
    autoPrint: saved.autoPrint ?? "ON_PLACED",
    kitchenCopies: saved.kitchenCopies ?? 1,
    customerCopies: saved.customerCopies ?? 1,
    largeItems: saved.receipt?.largeItems ?? false,
    fullCustomerName: saved.receipt?.fullCustomerName ?? false,
    headerText: saved.receipt?.headerText ?? "",
    footerText: saved.receipt?.footerText ?? "",
    hiddenSections: [...(saved.receipt?.hiddenSections ?? [])],
  };
}

/**
 * What to send back. The save replaces every setting, so the two this
 * screen does not show (how text is encoded for the printer) go back as
 * they came.
 */
export function settingsDocument(
  values: PrintSettingsValues,
  saved: Partial<PrinterSettingsDocument>,
): PrinterSettingsDocument {
  return {
    autoPrint: values.autoPrint,
    kitchenCopies: values.kitchenCopies,
    customerCopies: values.customerCopies,
    charset: saved.charset ?? "WINDOWS_1252",
    codeTable: saved.codeTable ?? 16,
    receipt: {
      headerText: values.headerText.trim(),
      footerText: values.footerText.trim(),
      fullCustomerName: values.fullCustomerName,
      largeItems: values.largeItems,
      hiddenSections: receiptSections
        .map((section) => section.id)
        .filter((id) => values.hiddenSections.includes(id)),
    },
  };
}

/** What a line of copies means: "No kitchen ticket prints by itself." */
export function copiesWarning(values: PrintSettingsValues) {
  if (values.autoPrint === "OFF") return undefined;
  if (values.kitchenCopies === 0 && values.customerCopies === 0)
    return "Both are set to 0, so nothing prints by itself.";
  if (values.kitchenCopies === 0)
    return "Kitchen tickets are set to 0, so the kitchen gets no ticket by itself.";
  return undefined;
}

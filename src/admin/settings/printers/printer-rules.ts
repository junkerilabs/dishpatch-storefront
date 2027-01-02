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
    advice: "Load a new roll and close the cover.",
  },
  COVER_OPEN: {
    label: "Cover open",
    advice: "Close the cover until it clicks.",
  },
  OVERHEATED: {
    label: "Overheated",
    advice: "Let it cool for a few minutes. Keep it away from heat.",
  },
  CUTTER_ERROR: {
    label: "Cutter jam",
    advice: "Turn it off, clear any jammed paper, then turn it on.",
  },
  OTHER_ERROR: {
    label: "Printer error",
    advice: `Turn it off and on. If the error stays, contact ${platformName} support.`,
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
  ETHERNET: "Ethernet",
  WIFI: "Wi-Fi",
  CELLULAR: "Cellular",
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
      advice: "Finish setup to start printing.",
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
      label: "Connecting",
      line: "This can take a minute. If it doesn’t connect, check the power and network cables.",
      troubles: [],
      setUp: true,
    };
  if (!printer.online) {
    const ago = agoWords(printer.lastSeenAt, now);
    const trouble = {
      id: "OFFLINE",
      label: "Offline",
      advice: "Check the power and network cables.",
    };
    return {
      tone: "bad",
      label: trouble.label,
      line: [ago && `Offline for ${ago}.`, trouble.advice]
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
    line: [seen ? `Last seen ${seen}` : "Connected", how]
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
  { id: "plug", label: "Plug in" },
  { id: "name", label: "Name" },
  { id: "connect", label: "Connect" },
  { id: "code", label: "Enter code" },
  { id: "test", label: "Test print" },
] as const;
export type AddStep = (typeof addSteps)[number]["id"];

export const newPrinterSchema = z.object({
  cpuId: z
    .string()
    .trim()
    .min(1, "Enter the CPU ID from the self-test page.")
    .max(64, "Use 64 characters or fewer.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Use only letters, numbers, - and _. Remove spaces and colons.",
    )
    .refine((value) => !value.startsWith("Prn"), {
      message:
        "That’s the printer’s name. Enter the CPU ID from the self-test page.",
    }),
  name: z
    .string()
    .trim()
    .min(1, "Enter a name, such as Kitchen.")
    .max(100, "Use 100 characters or fewer."),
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
        return "This printer is already added.";
      case "PRINTER_CLAIM_CODE_REJECTED":
        return "The code is wrong or expired. Print a new code and try again.";
      case "PRINTER_ALREADY_CLAIMED":
        return "This printer is already set up.";
      case "PRINTER_NOT_CLAIMED":
        return `This printer isn’t set up yet. Contact ${platformName} support to get its login.`;
      case "PRINTER_USES_OWN_BROKER":
        return "This location uses your own printer broker. Generate the login there.";
      case "PRINTING_OFF":
        return `Printing is off. Contact ${platformName} support.`;
      case "SERVICE_UNAVAILABLE":
        return "Printing is unavailable. Try again in a minute.";
    }
  return problemText(error);
}

export type AutoPrint = PrinterSettingsDocument["autoPrint"];

export const autoPrintChoices: readonly {
  value: AutoPrint;
  label: string;
}[] = [
  {
    value: "ON_PLACED",
    label: "When an order is placed",
  },
  {
    value: "ON_ACCEPTED",
    label: "When an order is accepted",
  },
  {
    value: "OFF",
    label: "Off",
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
      text: "Staff must print each ticket from the order.",
    };
  if (autoAccept === undefined) return undefined;
  if (autoAccept)
    return {
      tone: "info",
      text: "Orders are auto-accepted here, so both options print at the same time.",
    };
  return choice === "ON_PLACED"
    ? {
        tone: "info",
        text: "Tickets print before staff accept the order, so the kitchen may start an order that gets declined.",
      }
    : {
        tone: "info",
        text: "Nothing prints until staff accept the order.",
      };
}

type Section = NonNullable<ReceiptDocument["hiddenSections"]>[number];

/** The parts of a customer receipt a location can leave out, in print order. */
export const receiptSections: readonly { id: Section; label: string }[] = [
  { id: "STORE_ADDRESS", label: "Restaurant address" },
  { id: "STORE_PHONE", label: "Restaurant phone" },
  { id: "PLACED_TIME", label: "Order time" },
  { id: "DUE_TIME", label: "Due time" },
  { id: "CUSTOMER_PHONE", label: "Guest phone" },
  {
    id: "DELIVERY_ADDRESS",
    label: "Delivery address and driver note",
  },
  { id: "ITEM_PRICES", label: "Item prices" },
  { id: "ADD_ON_PRICES", label: "Add-on prices" },
  { id: "ITEM_NOTES", label: "Item notes" },
  { id: "ORDER_NOTES", label: "Order note" },
  {
    id: "TOTALS_BREAKDOWN",
    label: "Subtotal, fees, tax, discount and tip",
  },
  { id: "PAYMENT_STAMP", label: "Paid or unpaid label" },
];

export const copyChoices = [0, 1, 2, 3, 4, 5] as const;

export const printSettingsSchema = z.object({
  autoPrint: z.enum(["OFF", "ON_PLACED", "ON_ACCEPTED"]),
  kitchenCopies: z.number().int().min(0).max(5),
  customerCopies: z.number().int().min(0).max(5),
  largeItems: z.boolean(),
  fullCustomerName: z.boolean(),
  headerText: z.string().max(200, "Use 200 characters or fewer."),
  footerText: z.string().max(200, "Use 200 characters or fewer."),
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
    return "Nothing will print automatically.";
  if (values.kitchenCopies === 0)
    return "Kitchen tickets won’t print automatically.";
  return undefined;
}

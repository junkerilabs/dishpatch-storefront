import type {
  ExportTimeSheetColumnsItem,
  ExportTimeSheetFormat,
  ExportTimeSheetRows,
  TimeClockSettings,
} from "@/api/generated/model";

// What goes into the file of a time sheet. The backend makes the file and
// keeps the order of its columns; this knows only which ones make sense.

export type Rows = ExportTimeSheetRows;
export type FileColumn = ExportTimeSheetColumnsItem;
export type FileFormat = ExportTimeSheetFormat;

/** What somebody chose last, for the next time. Never whose hours. */
export type FileChoice = {
  rows: Rows;
  format: FileFormat;
  everyLocation: boolean;
  columns: FileColumn[];
};

export const rowNames: Record<Rows, string> = {
  PEOPLE: "Each person",
  WEEKS: "Each person and week",
  SHIFTS: "Each shift",
};

export const columnNames: Record<FileColumn, string> = {
  EMPLOYEE: "Employee",
  EMPLOYEE_NUMBER: "Employee number",
  LOCATION: "Location",
  CLOCKED_IN: "Clocked in",
  CLOCKED_OUT: "Clocked out",
  REGULAR_HOURS: "Regular hours",
  OVERTIME_HOURS: "Overtime hours",
  TOTAL_HOURS: "Total hours",
  CORRECTED: "Corrected",
  NEEDS_A_LOOK: "Needs a look",
  PAID_BREAKS: "Paid breaks",
  UNPAID_BREAKS: "Unpaid breaks",
  CASH_TIPS: "Cash tips",
  PAY: "Pay (estimate)",
};

/**
 * In the order they have in the file. A time of day needs a row for itself,
 * and pay is only for whoever sees what people earn.
 */
export const columnsFor = (rows: Rows, seesPay = false) =>
  (Object.keys(columnNames) as FileColumn[]).filter(
    (column) =>
      (seesPay || column !== "PAY") &&
      (rows === "SHIFTS" ||
        (column !== "CLOCKED_IN" && column !== "CLOCKED_OUT")),
  );

/** The columns that the two quick files have, as the backend chooses them. */
export function usualColumns(
  rows: Rows,
  rules: TimeClockSettings | undefined,
  everyLocation: boolean,
): FileColumn[] {
  const usual: FileColumn[] =
    rows === "SHIFTS"
      ? [
          "EMPLOYEE",
          "CLOCKED_IN",
          "CLOCKED_OUT",
          "TOTAL_HOURS",
          "CORRECTED",
          "NEEDS_A_LOOK",
        ]
      : ["EMPLOYEE", "REGULAR_HOURS", "OVERTIME_HOURS", "TOTAL_HOURS"];
  if (rows === "PEOPLE") usual.push("NEEDS_A_LOOK");
  if (everyLocation) usual.push("LOCATION");
  if (rules?.paidBreaks || rules?.unpaidBreaks)
    usual.push("PAID_BREAKS", "UNPAID_BREAKS");
  if (rules && rules.asksCashTips !== false) usual.push("CASH_TIPS");
  return columnsFor(rows).filter((column) => usual.includes(column));
}

const KEPT = "dp-time-sheet-file";

export function keepChoice(choice: FileChoice) {
  try {
    localStorage.setItem(KEPT, JSON.stringify(choice));
  } catch {
    // A full or closed store costs only the memory of a choice.
  }
}

/** What was chosen last time, if it still means something. */
export function keptChoice(seesPay = false): FileChoice | undefined {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? "null");
    if (!kept || !(kept.rows in rowNames) || !Array.isArray(kept.columns))
      return undefined;
    const columns = columnsFor(kept.rows, seesPay).filter((column) =>
      kept.columns.includes(column),
    );
    return columns.length === 0
      ? undefined
      : {
          rows: kept.rows,
          format: kept.format === "XLSX" ? "XLSX" : "CSV",
          everyLocation: kept.everyLocation === true,
          columns,
        };
  } catch {
    return undefined;
  }
}

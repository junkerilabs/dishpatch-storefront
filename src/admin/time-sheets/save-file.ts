import { exportTimeSheet } from "@/api/generated/endpoints/time-sheet-controller/time-sheet-controller";
import type { ExportTimeSheetParams } from "@/api/generated/model";

/** Asks the backend for a file, and has the browser save it under its name. */
export async function saveTimeSheet(
  locationId: string,
  params: ExportTimeSheetParams,
) {
  const answer = await exportTimeSheet(locationId, params);
  const data = answer.data as unknown;
  const file =
    data instanceof Blob
      ? data
      : // The mark at the start lets a spreadsheet read names as UTF-8.
        new Blob([`\uFEFF${(data as string | undefined) ?? ""}`], {
          type: "text/csv;charset=utf-8",
        });
  const named = answer.headers
    .get("Content-Disposition")
    ?.match(/filename="?([\w.-]+)"?/)?.[1];
  const address = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = address;
  link.download =
    named ?? `time-sheet.${params.format === "XLSX" ? "xlsx" : "csv"}`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(address);
}

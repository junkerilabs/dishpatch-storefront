"use client";

import { useState } from "react";
import type {
  ExportTimeSheetParams,
  TeamMember,
  TimeClockSettings,
} from "@/api/generated/model";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Check } from "@/components/admin/field";
import { Pick } from "@/components/admin/pick";
import {
  columnNames,
  columnsFor,
  type FileChoice,
  type FileColumn,
  keepChoice,
  keptChoice,
  type Rows,
  rowNames,
  usualColumns,
} from "./file-rules";
import { saveTimeSheet } from "./save-file";

/** Chooses what goes into the file for payroll or an accountant. */
export function FileDialog({
  locationId,
  params,
  period,
  rules,
  people,
  places,
  seesPay,
  onClose,
}: {
  locationId: string;
  /** The days of the page. The file has the same ones. */
  params: ExportTimeSheetParams;
  /** The same days, in words. */
  period: string;
  rules: TimeClockSettings | undefined;
  /** Everybody who worked on those days. */
  people: readonly TeamMember[];
  /** How many locations the person may read hours of. */
  places: number;
  /** Whether the person may know what people earn. */
  seesPay: boolean;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<FileChoice>(() => {
    const kept = keptChoice(seesPay);
    return kept
      ? { ...kept, everyLocation: kept.everyLocation && places > 1 }
      : {
          rows: "WEEKS",
          format: "CSV",
          everyLocation: false,
          columns: usualColumns("WEEKS", rules, false),
        };
  });
  const [some, setSome] = useState(false);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState<{ people?: string; columns?: string }>(
    {},
  );
  const [error, setError] = useState<unknown>();
  const change = (next: Partial<FileChoice>) =>
    setChoice((now) => ({ ...now, ...next }));

  function chooseRows(rows: Rows) {
    // Another kind of row has other usual columns. Those somebody added stay.
    const before = usualColumns(choice.rows, rules, choice.everyLocation);
    const added = choice.columns.filter((column) => !before.includes(column));
    const usual = usualColumns(rows, rules, choice.everyLocation);
    change({
      rows,
      columns: columnsFor(rows, seesPay).filter(
        (column) => usual.includes(column) || added.includes(column),
      ),
    });
  }

  function chooseLocations(everyLocation: boolean) {
    const columns = new Set(choice.columns);
    // Nobody can tell the rows of two locations apart without it.
    if (everyLocation) columns.add("LOCATION");
    else columns.delete("LOCATION");
    change({
      everyLocation,
      columns: columnsFor(choice.rows, seesPay).filter((column) =>
        columns.has(column),
      ),
    });
  }

  function tick(column: FileColumn, on: boolean) {
    change({
      columns: columnsFor(choice.rows, seesPay).filter((each) =>
        each === column ? on : choice.columns.includes(each),
      ),
    });
  }

  async function save() {
    const found = {
      people:
        some && ticked.size === 0 ? "Tick at least one person." : undefined,
      columns:
        choice.columns.length === 0 ? "Tick at least one column." : undefined,
    };
    setMissing(found);
    setError(undefined);
    if (found.people || found.columns) return;
    setBusy(true);
    try {
      await saveTimeSheet(locationId, {
        ...params,
        ...choice,
        ...(some ? { userId: [...ticked] } : {}),
      });
      keepChoice(choice);
      onClose();
    } catch (refused) {
      setError(refused);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      title="Download hours"
      action="Download"
      busyAction="Making the file…"
      variant="dark"
      busy={busy}
      error={error}
      errorTitle="The file could not be made"
      onConfirm={() => void save()}
      onClose={onClose}
      fields={
        <>
          <Pick
            label="One row for"
            value={choice.rows}
            options={(["PEOPLE", "WEEKS", "SHIFTS"] as const).map((value) => ({
              value,
              label: rowNames[value],
            }))}
            onChange={chooseRows}
          />
          {places > 1 ? (
            <Pick
              label="Locations"
              value={choice.everyLocation ? "all" : "one"}
              options={[
                { value: "one", label: "This one" },
                { value: "all", label: `All ${places}` },
              ]}
              onChange={(value) => chooseLocations(value === "all")}
            />
          ) : null}
          <div className="grid gap-1.5">
            <Pick
              label="People"
              value={some ? "some" : "all"}
              options={[
                { value: "all", label: "Everybody" },
                { value: "some", label: "Choose people" },
              ]}
              error={some ? missing.people : undefined}
              onChange={(value) => setSome(value === "some")}
            />
            {some ? (
              <fieldset className="border-line m-0 grid max-h-44 overflow-y-auto rounded-md border px-3 py-1">
                <legend className="sr-only">Whose hours</legend>
                {people.map(({ userId = "", name }) => (
                  <Check
                    key={userId}
                    label={name}
                    checked={ticked.has(userId)}
                    onChange={(event) => {
                      const next = new Set(ticked);
                      if (event.target.checked) next.add(userId);
                      else next.delete(userId);
                      setTicked(next);
                    }}
                  />
                ))}
              </fieldset>
            ) : null}
          </div>
          <fieldset
            aria-describedby={missing.columns ? "no-columns" : undefined}
            className="m-0 min-w-0 border-0 p-0"
          >
            <legend className="mb-1 p-0 text-[13px] font-bold">Columns</legend>
            <div className="grid grid-cols-2 gap-x-3">
              {columnsFor(choice.rows, seesPay).map((column) => (
                <Check
                  key={column}
                  label={columnNames[column]}
                  className="min-h-9"
                  checked={choice.columns.includes(column)}
                  onChange={(event) => tick(column, event.target.checked)}
                />
              ))}
            </div>
            {missing.columns ? (
              <p
                id="no-columns"
                className="text-badtx text-[13px] font-semibold"
              >
                {missing.columns}
              </p>
            ) : null}
          </fieldset>
          <Pick
            label="File"
            value={choice.format}
            options={[
              { value: "CSV", label: "CSV" },
              { value: "XLSX", label: "Excel" },
            ]}
            onChange={(format) => change({ format })}
          />
        </>
      }
    >
      <p>{period}. A shift that misses a time adds no hours.</p>
    </ConfirmDialog>
  );
}

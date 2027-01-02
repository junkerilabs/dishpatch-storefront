"use client";

import Link from "next/link";
import { useState } from "react";
import { useGetLaborCost } from "@/api/generated/endpoints/pay-controller/pay-controller";
import type {
  GetLaborCostParams,
  LaborCostDay,
  LaborCostFigures,
  LaborCostLocation,
  LaborCostPerson,
} from "@/api/generated/model";
import { Card, CardHead } from "@/components/admin/card";
import { type Column, DataTable } from "@/components/admin/data-table";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Segmented } from "@/components/admin/segmented";
import { StatBand } from "@/components/admin/stat-band";
import { formatMoney } from "@/lib/money";
import { adminHref } from "../locations";
import { FOOD_MEANS } from "../reports/reports-rules";
import { dayText, hoursText } from "../time-sheets/time-rules";
import { costKnown, shareText } from "./pay-rules";

type By = "people" | "days" | "locations";

/** What the hours shown cost, beside what was sold. An estimate, no payroll. */
export function LaborCost({
  locationId,
  params,
  places,
}: {
  locationId: string;
  /** The days of the page. */
  params: GetLaborCostParams;
  /** How many locations the person may read hours of. */
  places: number;
}) {
  const [by, setBy] = useState<By>("people");
  const query = useGetLaborCost(
    locationId,
    { ...params, ...(places > 1 ? { everyLocation: true } : {}) },
    { query: { placeholderData: (before) => before } },
  );
  const data = query.data?.data;
  const currency = data?.currency ?? "USD";
  const total = data?.total;
  const loading = query.isPending || query.isPlaceholderData;
  const unpaid = (data?.people ?? []).filter(
    ({ figures }) => (figures?.withoutRateMinutes ?? 0) > 0,
  );

  return (
    <Card aria-labelledby="labor-title">
      <CardHead
        id="labor-title"
        title="Labor cost"
        sub="An estimate from the hours and the hourly pay. It is not a payroll run: taxes and tips are not in it."
      />
      {!data ? (
        <div className="px-4 pb-4 text-sm">
          {query.isError ? (
            <ProblemNotice
              title="The labor cost could not be loaded"
              error={query.error}
              onRetry={() => void query.refetch()}
            />
          ) : (
            <p role="status" className="text-mut">
              Loading…
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-3 px-4 pb-4">
            <StatBand
              label="Labor cost and sales"
              stats={[
                {
                  label: "Labor cost",
                  value: formatMoney({ amount: total?.cost, currency }),
                  note: hoursText(total?.workedMinutes),
                },
                {
                  label: "Net sales",
                  value: formatMoney({ amount: total?.netSales, currency }),
                  note: FOOD_MEANS,
                },
                {
                  label: "Share of sales",
                  value:
                    total?.share && costKnown(total)
                      ? shareText(total.share)
                      : "None yet",
                  note: total?.share
                    ? "Labor cost for what was sold"
                    : "Nothing was sold in this time",
                },
              ]}
            />
            {unpaid.length > 0 ? (
              <Notice tone="warn" quiet title="The cost is too low">
                <p>
                  {hoursText(total?.withoutRateMinutes)} have no hourly pay. Set
                  it for{" "}
                  {unpaid.map(({ userId, name }, index) => (
                    <span key={userId}>
                      {index > 0 ? ", " : ""}
                      <Link
                        href={adminHref(`/settings/team/${userId}`, locationId)}
                        className="font-semibold underline underline-offset-[3px]"
                      >
                        {name}
                      </Link>
                    </span>
                  ))}
                  .
                </p>
              </Notice>
            ) : null}
            <p className="text-ink2 text-sm">
              {data.overtimeAfterHours === undefined
                ? "This location counts no overtime."
                : `Overtime, after ${data.overtimeAfterHours} hours a week at this location, costs one and a half times the pay.`}
            </p>
            <div>
              <Segmented
                label="Labor cost by"
                value={by}
                options={[
                  { value: "people", label: "By person" },
                  { value: "days", label: "By day" },
                  ...(places > 1
                    ? [{ value: "locations" as const, label: "By location" }]
                    : []),
                ]}
                onChange={setBy}
              />
            </div>
          </div>
          {by === "people" ? (
            <DataTable<LaborCostPerson>
              label="Labor cost by person"
              rowKey={({ userId }) => userId ?? ""}
              rows={data.people}
              loading={loading}
              columns={[
                { id: "name", header: "Employee", cell: ({ name }) => name },
                ...hours<LaborCostPerson>(),
                cost<LaborCostPerson>(() => currency),
              ]}
              empty="Nobody clocked in during this time."
            />
          ) : by === "days" ? (
            <DataTable<LaborCostDay>
              label="Labor cost by day"
              rowKey={({ date }) => date ?? ""}
              rows={data.days}
              loading={loading}
              columns={[
                {
                  id: "day",
                  header: "Day",
                  cell: ({ date }) => dayText(date),
                },
                ...hours<LaborCostDay>(),
                cost<LaborCostDay>(() => currency),
                ...sales<LaborCostDay>(() => currency),
              ]}
              empty="No hours and no sales in this time."
            />
          ) : (
            <DataTable<LaborCostLocation>
              label="Labor cost by location"
              rowKey={(row) => row.locationId ?? ""}
              rows={data.locations}
              loading={loading}
              columns={[
                { id: "place", header: "Location", cell: ({ name }) => name },
                ...hours<LaborCostLocation>(),
                cost<LaborCostLocation>((row) => row.currency),
                ...sales<LaborCostLocation>((row) => row.currency),
              ]}
              empty="No hours in this time."
            />
          )}
        </>
      )}
    </Card>
  );
}

type Row = { figures?: LaborCostFigures };

const hours = <T extends Row>(): Column<T>[] => [
  {
    id: "hours",
    header: "Hours",
    numeric: true,
    cell: ({ figures }) => hoursText(figures?.workedMinutes),
  },
  {
    id: "overtime",
    header: "Overtime",
    numeric: true,
    cell: ({ figures }) => hoursText(figures?.overtimeMinutes),
  },
];

const cost = <T extends Row>(
  currencyOf: (row: T) => string | undefined,
): Column<T> => ({
  id: "cost",
  header: "Labor cost",
  numeric: true,
  cell: (row) =>
    row.figures && costKnown(row.figures) ? (
      <b>
        {formatMoney({ amount: row.figures.cost, currency: currencyOf(row) })}
      </b>
    ) : (
      <span className="text-mut">No pay set</span>
    ),
});

const sales = <T extends Row>(
  currencyOf: (row: T) => string | undefined,
): Column<T>[] => [
  {
    id: "sales",
    header: "Net sales",
    numeric: true,
    cell: (row) =>
      formatMoney({
        amount: row.figures?.netSales,
        currency: currencyOf(row),
      }),
  },
  {
    id: "share",
    header: "Share",
    numeric: true,
    cell: ({ figures = {} }) =>
      !figures.share ? (
        <span className="text-mut">No sales</span>
      ) : costKnown(figures) ? (
        shareText(figures.share)
      ) : (
        <span className="text-mut">No pay set</span>
      ),
  },
];

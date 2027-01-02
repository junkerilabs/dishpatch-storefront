"use client";

import { useListExtras } from "@/api/generated/endpoints/extra-controller/extra-controller";
import { useListPlanStatuses } from "@/api/generated/endpoints/plan-status-controller/plan-status-controller";
import type {
  LocationPlanStatus,
  RestaurantExtra,
} from "@/api/generated/model";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { DataTable } from "@/components/admin/data-table";
import { Notice } from "@/components/admin/notice";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { platformName } from "@/lib/platform";
import { extraNames, planWords } from "./settings-rules";

/**
 * Each location's plan and what the backend warns about. Read-only: a plan
 * is changed by Dishpatch.
 */
export function Plan({
  locationId,
  owner,
}: {
  locationId: string | undefined;
  /** Only owners see what the extras cost. */
  owner: boolean;
}) {
  const plans = useListPlanStatuses({ size: 50 });
  const rows = plans.data?.data.content;
  const warned = (rows ?? []).filter((row) => row.state?.warning);
  return (
    <div className="grid max-w-3xl gap-4">
      {warned.map((row) => (
        <Notice key={row.locationId} tone="warn" title={row.name}>
          <p>{row.state?.warning}</p>
        </Notice>
      ))}
      <Card>
        <CardHead
          title="Subscriptions"
          sub={`To change your plan, contact ${platformName} support.`}
        />
        <DataTable<LocationPlanStatus>
          label="Subscriptions"
          rows={rows}
          rowKey={(row, index) => row.locationId ?? String(index)}
          loading={plans.isPending}
          error={plans.error ?? undefined}
          onRetry={() => void plans.refetch()}
          empty="No plan yet."
          rowClassName={(row) =>
            row.locationId === locationId ? "bg-soft/60" : undefined
          }
          columns={[
            {
              id: "name",
              header: "Location",
              cell: (row) => <b>{row.name}</b>,
            },
            {
              id: "plan",
              header: "Plan",
              cell: (row) => row.plan ?? "None",
            },
            {
              id: "state",
              header: "Status",
              cell: (row) => {
                const words = planWords(row.state);
                return (
                  <>
                    <Chip tone={words.tone}>{words.label}</Chip>
                    {words.left ? (
                      <span className="text-mut ml-2 text-[13px]">
                        {words.left}
                      </span>
                    ) : null}
                  </>
                );
              },
            },
          ]}
        />
      </Card>
      {owner ? <Extras locations={rows ?? []} /> : null}
    </div>
  );
}

const price = (amount: string | undefined, currency: string | undefined) =>
  amount && currency ? formatMoney({ amount, currency }) : "";

/** What the restaurant pays for beside its plans (KAN-412). Read-only. */
function Extras({ locations }: { locations: LocationPlanStatus[] }) {
  const extras = useListExtras({ size: 100 });
  const rows = extras.data?.data.content;
  const where = (extra: RestaurantExtra) =>
    extra.locationId
      ? (locations.find((row) => row.locationId === extra.locationId)?.name ??
        "One location")
      : "All locations";
  const name = (extra: RestaurantExtra) =>
    extraNames[extra.extra ?? ""] ?? "Other";
  const warned = (rows ?? []).filter((extra) => extra.warning);
  return (
    <>
      {warned.map((extra) => (
        <Notice
          key={`${extra.extra}-${extra.locationId}`}
          tone="warn"
          title={
            extra.locationId ? `${name(extra)}, ${where(extra)}` : name(extra)
          }
        >
          <p>{extra.warning}</p>
        </Notice>
      ))}
      <Card>
        <CardHead
          title="Add-ons"
          sub={`To add or remove add-ons, contact ${platformName} support.`}
        />
        <DataTable<RestaurantExtra>
          label="Add-ons"
          rows={rows}
          rowKey={(row, index) =>
            row.extra ? `${row.extra}-${row.locationId}` : String(index)
          }
          loading={extras.isPending}
          error={extras.error ?? undefined}
          onRetry={() => void extras.refetch()}
          empty="No add-ons yet."
          columns={[
            {
              id: "extra",
              header: "Add-on",
              cell: (row) => <b>{name(row)}</b>,
            },
            { id: "where", header: "Location", cell: where },
            {
              id: "state",
              header: "Status",
              cell: (row) => {
                const words = planWords(row);
                return (
                  <>
                    <Chip tone={words.tone}>{words.label}</Chip>
                    {row.state === "CANCELED" && row.on ? (
                      <span className="text-mut ml-2 text-[13px]">
                        Ends{" "}
                        {formatDate(row.paidThrough, undefined, {
                          dateStyle: "medium",
                        })}
                      </span>
                    ) : row.on && words.left ? (
                      <span className="text-mut ml-2 text-[13px]">
                        {words.left}
                      </span>
                    ) : null}
                  </>
                );
              },
            },
            {
              id: "price",
              header: "Monthly",
              numeric: true,
              cell: (row) => price(row.monthlyPrice, row.currency),
            },
            {
              id: "setup",
              header: "One-time setup",
              numeric: true,
              cell: (row) => price(row.setupFee, row.currency),
            },
          ]}
        />
      </Card>
    </>
  );
}

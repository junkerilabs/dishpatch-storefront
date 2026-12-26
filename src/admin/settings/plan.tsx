"use client";

import { useListPlanStatuses } from "@/api/generated/endpoints/plan-status-controller/plan-status-controller";
import type { LocationPlanStatus } from "@/api/generated/model";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { DataTable } from "@/components/admin/data-table";
import { Notice } from "@/components/admin/notice";
import { platformName } from "@/lib/platform";
import { planWords } from "./settings-rules";

/**
 * Each location's plan and what the backend warns about. Read-only: a plan
 * is changed by Dishpatch.
 */
export function Plan({ locationId }: { locationId: string | undefined }) {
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
          title="Plan"
          sub={`Only ${platformName} changes a plan. Ask ${platformName} if it should be different.`}
        />
        <DataTable<LocationPlanStatus>
          label="Plans"
          rows={rows}
          rowKey={(row, index) => row.locationId ?? String(index)}
          loading={plans.isPending}
          error={plans.error ?? undefined}
          onRetry={() => void plans.refetch()}
          empty="No location has a plan yet."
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
    </div>
  );
}

"use client";

import { useListAuditEvents } from "@/api/generated/endpoints/audit-controller/audit-controller";
import { useListUsers } from "@/api/generated/endpoints/user-management-controller/user-management-controller";
import type { AuditEventResponse } from "@/api/generated/model";
import { Card } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { DataTable } from "@/components/admin/data-table";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Pager } from "@/components/admin/pager";
import { formatDate } from "@/lib/format";
import { useListParams } from "../use-list-params";
import { actionWords, actorWords, outcomeWords } from "./settings-rules";

const pageSize = 50;

/**
 * Who signed in and who changed what at the restaurant, newest first, in
 * plain words. For owners only: the shell refuses anyone else.
 */
export function ActivityLog() {
  const { params, href } = useListParams();
  const events = useListAuditEvents({
    page: params.page - 1,
    size: pageSize,
  });
  // The log names people by id. The team list gives their names.
  const people = useListUsers({ size: 200 });
  const names = new Map(
    (people.data?.data.content ?? []).flatMap((person) =>
      person.id ? [[person.id, person.name || person.email || ""]] : [],
    ),
  );
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const rows = events.data?.data.content;

  return (
    <PageMain>
      <PageHeader
        title="Activity log"
        sub="Who signed in, and who changed what. Newest first, in this device’s time."
      />
      <Card>
        <DataTable<AuditEventResponse>
          label="Activity"
          rows={rows}
          rowKey={(row, index) => row.id ?? String(index)}
          loading={events.isPending}
          error={events.error ?? undefined}
          onRetry={() => void events.refetch()}
          empty="Nothing has been recorded yet."
          columns={[
            {
              id: "action",
              header: "What happened",
              title: true,
              cell: (row) => actionWords(row.action),
            },
            {
              id: "actor",
              header: "Who",
              cell: (row) => actorWords(row, names),
            },
            {
              id: "occurredAt",
              header: "When",
              cell: (row) => (
                <span className="whitespace-nowrap">
                  {formatDate(row.occurredAt, zone)}
                </span>
              ),
            },
            {
              id: "outcome",
              header: "Outcome",
              cell: (row) => {
                const words = outcomeWords(row.outcome);
                return <Chip tone={words.tone}>{words.label}</Chip>;
              },
            },
          ]}
        />
        <Pager
          page={events.data?.data.page}
          shown={rows?.length ?? 0}
          noun="events"
          href={(page) => href({ page })}
        />
      </Card>
    </PageMain>
  );
}

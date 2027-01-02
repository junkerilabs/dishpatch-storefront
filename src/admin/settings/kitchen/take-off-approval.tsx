"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  getGetTakeOffApprovalQueryKey,
  setTakeOffApproval,
  useGetTakeOffApproval,
} from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import { Card } from "@/components/admin/card";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import { useSave } from "../location/use-save";

const label = "Require a manager PIN to remove sent items";

/**
 * Whether staff need a manager to take a dish off an order that the kitchen
 * already has. It is on at first, and only an owner changes it.
 */
export function TakeOffApproval({ locationId }: { locationId: string }) {
  const setting = useGetTakeOffApproval(locationId);
  const queries = useQueryClient();
  const save = useSave(setting.refetch);

  if (setting.isPending) return null;
  if (!setting.data)
    return (
      <ProblemNotice
        title="Manager PIN setting could not be loaded"
        error={setting.error}
        onRetry={() => void setting.refetch()}
      />
    );

  const { needed } = setting.data.data;
  const change = () =>
    save.run(async () =>
      queries.setQueryData(
        getGetTakeOffApprovalQueryKey(locationId),
        await setTakeOffApproval(locationId, { needed: !needed }),
      ),
    );
  return (
    <Card aria-label="Removed items" className="px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <b className="block">{label}</b>
          <span className="text-mut text-sm">
            {" "}
            Applies after an order is sent to the kitchen.
          </span>
        </div>
        <Switch
          label={label}
          checked={needed}
          disabled={save.busy}
          onClick={() => void change()}
        />
      </div>
      <div className="mt-2 grid gap-2 empty:hidden">
        {save.notices}
        {save.saved ? (
          <Notice tone="ok" className="py-2">
            <p>
              {needed
                ? "A manager PIN is now required."
                : "A manager PIN is no longer required."}
            </p>
          </Notice>
        ) : null}
      </div>
    </Card>
  );
}

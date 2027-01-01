"use client";

import { setTakeOffApproval } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import { Card } from "@/components/admin/card";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import { useLocation } from "../location/use-location";
import { useSave } from "../location/use-save";

const label = "A manager’s PIN to take off a dish that was sent";

/**
 * Whether staff need a manager to take a dish off an order that the kitchen
 * already has. It is on at first, and only an owner changes it.
 */
export function TakeOffApproval({ locationId }: { locationId: string }) {
  const { admin, place, shared } = useLocation(locationId);
  const save = useSave(shared.refresh);

  if (admin.isPending) return null;
  if (!place)
    return (
      <ProblemNotice
        title="Who may take dishes off could not be loaded"
        error={admin.error}
        onRetry={() => void admin.refetch()}
      />
    );

  const needed = place.takingOffNeedsManager ?? true;
  const change = () =>
    save.run(async () =>
      shared.apply(await setTakeOffApproval(locationId, { needed: !needed })),
    );
  return (
    <Card aria-label="Dishes taken off" className="px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <b className="block">{label}</b>
          <span className="text-mut text-sm">
            Until the kitchen has a dish, staff take it off by themselves. After
            that they always say why, and the day’s sales on the till list it.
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
                ? "Staff need a manager’s PIN for it now."
                : "Staff take sent dishes off by themselves now, and say why."}
            </p>
          </Notice>
        ) : null}
      </div>
    </Card>
  );
}

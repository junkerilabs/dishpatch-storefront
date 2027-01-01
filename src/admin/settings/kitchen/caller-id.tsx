"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  changeCallerId,
  getGetCallerIdQueryKey,
  useGetCallerId,
} from "@/api/generated/endpoints/phone-call-controller/phone-call-controller";
import { Card } from "@/components/admin/card";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import { useSave } from "../location/use-save";

/** Whether a location's tills show who is calling. It is off at first. */
export function CallerId({ locationId }: { locationId: string }) {
  const setting = useGetCallerId(locationId);
  const queries = useQueryClient();
  const save = useSave(setting.refetch);

  if (setting.isPending) return null;
  if (!setting.data)
    return (
      <ProblemNotice
        title="Caller ID could not be loaded"
        error={setting.error}
        onRetry={() => void setting.refetch()}
      />
    );

  const { on } = setting.data.data;
  const change = () =>
    save.run(async () =>
      queries.setQueryData(
        getGetCallerIdQueryKey(locationId),
        await changeCallerId(locationId, { on: !on }),
      ),
    );
  return (
    <Card aria-label="Caller ID" className="px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <b className="block">Show who is calling on the tills</b>
          <span className="text-mut text-sm">
            Staff see the caller’s name, orders and earlier calls, and can start
            their order. Calls show once the phone line is connected.
          </span>
        </div>
        <Switch
          label="Show who is calling on the tills"
          checked={on}
          disabled={save.busy}
          onClick={() => void change()}
        />
      </div>
      <div className="mt-2 grid gap-2 empty:hidden">
        {save.notices}
        {save.saved ? (
          <Notice tone="ok" className="py-2">
            <p>
              {on
                ? "Caller ID is on for this location’s tills."
                : "Caller ID is off. Calls that were kept are deleted once they are 90 days old."}
            </p>
          </Notice>
        ) : null}
      </div>
    </Card>
  );
}

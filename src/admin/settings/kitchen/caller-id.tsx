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
          <b className="block">Caller ID</b>
          <span className="text-mut text-sm">
            Show the caller’s name and past orders on the POS. Needs a connected
            phone line.
          </span>
        </div>
        <Switch
          label="Caller ID"
          checked={on}
          disabled={save.busy}
          onClick={() => void change()}
        />
      </div>
      <div className="mt-2 grid gap-2 empty:hidden">
        {save.notices}
        {save.saved ? (
          <Notice tone="ok" className="py-2">
            <p>{on ? "Caller ID is on." : "Caller ID is off."}</p>
          </Notice>
        ) : null}
      </div>
    </Card>
  );
}

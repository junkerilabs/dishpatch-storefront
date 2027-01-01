"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  changeProgramAccessSettings,
  disconnectProgram,
  getGetProgramAccessSettingsQueryKey,
  getListProgramConnectionsQueryKey,
  useGetProgramAccessSettings,
  useListProgramConnections,
} from "@/api/generated/endpoints/program-access-controller/program-access-controller";
import type { ProgramConnectionResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { Button } from "@/components/admin/button";
import { Card, CardHead, Mono } from "@/components/admin/card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { CopyButton } from "@/components/admin/copy-button";
import { DataTable } from "@/components/admin/data-table";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import { formatDate } from "@/lib/format";
import { WhatItReads } from "../connect/what-it-reads";

const title = "Chat agents";
const nameOf = (one: ProgramConnectionResponse | undefined) =>
  one?.programName ?? "This chat agent";

/**
 * Whether chat apps may read this restaurant, and which ones do (KAN-400).
 * An owner has the switch and sees everyone's; a manager sees their own.
 * The card is not there at all where the backend cannot connect any.
 */
export function ChatAgents({ owner }: { owner: boolean }) {
  const queries = useQueryClient();
  const settings = useGetProgramAccessSettings();
  const current = settings.data?.data;
  const on = current?.allowed === true;
  const list = useListProgramConnections(
    { size: 50 },
    { query: { enabled: on } },
  );
  const [asking, setAsking] = useState<
    "off" | { disconnect: ProgramConnectionResponse }
  >();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  /** Takes the keyboard once a connection, and its button, is gone. */
  const card = useRef<HTMLElement>(null);
  const gone = useRef(false);

  if (settings.isError)
    return (
      <Card>
        <CardHead title={title} />
        <div className="px-4 pb-4">
          <ProblemNotice
            title="The chat agents could not be loaded"
            error={settings.error}
            onRetry={() => void settings.refetch()}
          />
        </div>
      </Card>
    );
  if (!current?.available) return null;

  function close() {
    setAsking(undefined);
    setFailure(undefined);
  }

  async function allow(allowed: boolean) {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const answer = await changeProgramAccessSettings({ allowed });
      queries.setQueryData(getGetProgramAccessSettingsQueryKey(), answer);
      // Turning it off ends every connection, so none is kept to show later.
      queries.removeQueries({ queryKey: getListProgramConnectionsQueryKey() });
      close();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect(id: string | undefined) {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    try {
      await disconnectProgram(id ?? "");
      gone.current = true;
    } catch (error) {
      // Someone else did it a moment ago: it is as this person wants it.
      gone.current = error instanceof ApiProblem && error.status === 404;
      if (!gone.current) setFailure(error);
    } finally {
      if (gone.current) close();
      await list.refetch();
      setBusy(false);
    }
  }

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const leaving = asking && asking !== "off" ? asking.disconnect : undefined;
  return (
    <Card ref={card} tabIndex={-1} aria-label={title} className="outline-none">
      <CardHead
        title={title}
        sub="Let a chat app you already use, such as ChatGPT or Claude, answer questions about this restaurant."
      >
        {owner ? (
          <span className="flex flex-none items-center gap-2.5 font-bold">
            {on ? "On" : "Off"}
            <Switch
              label={title}
              checked={on}
              aria-busy={busy || undefined}
              onClick={() => (on ? setAsking("off") : void allow(true))}
            />
          </span>
        ) : (
          <b className="flex-none">{on ? "On" : "Off"}</b>
        )}
      </CardHead>
      <div className="grid gap-4 px-4 pb-4">
        {failure && !asking ? (
          <ProblemNotice
            title="Chat agents were not turned on"
            error={failure}
          />
        ) : null}
        <WhatItReads owner={owner} heading="h3" />
        <p className="text-mut text-sm">
          {!on
            ? owner
              ? "While this is off, no chat app can be connected."
              : "While this is off, no chat app can be connected. An owner can turn it on."
            : owner
              ? "Owners and managers can connect a chat app from the app itself. A manager’s sees only their locations."
              : "You can connect a chat app from the app itself. It sees only your locations."}
        </p>
        {on && current.address ? (
          <div className="grid justify-items-start text-sm">
            <span className="text-mut">Address for the chat app</span>
            <Mono className="text-[15px] [overflow-wrap:anywhere]">
              {current.address}
            </Mono>
            <CopyButton label="Copy the address" text={current.address} />
          </div>
        ) : null}
      </div>
      {on ? (
        <DataTable
          label="Connected chat agents"
          rows={list.data?.data.content}
          rowKey={(one) => one.id ?? ""}
          loading={list.isPending}
          error={list.error}
          onRetry={() => void list.refetch()}
          empty="No chat agent is connected."
          columns={[
            {
              id: "name",
              header: "Chat app",
              cell: (one) => <b className="break-words">{nameOf(one)}</b>,
            },
            {
              id: "who",
              header: "Connected by",
              cell: (one) => one.userName,
            },
            {
              id: "approved",
              header: "Connected",
              cell: (one) => formatDate(one.approvedAt, zone),
            },
            {
              id: "used",
              header: "Last used",
              cell: (one) => formatDate(one.lastUsedAt, zone) || "Not yet",
            },
            {
              id: "actions",
              header: "Actions",
              hiddenHeader: true,
              numeric: true,
              cell: (one) => (
                <Button
                  variant="danger"
                  aria-label={`Disconnect ${nameOf(one)}, connected by ${one.userName}`}
                  onClick={() => {
                    gone.current = false;
                    setAsking({ disconnect: one });
                  }}
                >
                  Disconnect
                </Button>
              ),
            },
          ]}
        />
      ) : null}
      <ConfirmDialog
        open={asking === "off"}
        title="Turn chat agents off?"
        action="Turn off"
        busyAction="Turning off…"
        busy={busy}
        error={failure}
        errorTitle="Chat agents are still on"
        onConfirm={() => void allow(false)}
        onClose={close}
      >
        <p>
          Every connected chat agent is disconnected, for everyone at this
          restaurant. Turning this on again does not bring them back.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={leaving !== undefined}
        title={`Disconnect ${nameOf(leaving)}?`}
        action="Disconnect"
        busyAction="Disconnecting…"
        busy={busy}
        error={failure}
        errorTitle="Still connected"
        finalFocus={() => (gone.current ? card.current : true)}
        onConfirm={() => void disconnect(leaving?.id)}
        onClose={close}
      >
        <p>
          From then on it can read nothing here. To use it again, connect it
          from the chat app.
        </p>
      </ConfirmDialog>
    </Card>
  );
}

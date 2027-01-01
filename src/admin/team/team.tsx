"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  getListUsersQueryKey,
  inviteUser,
  useListUsers,
} from "@/api/generated/endpoints/user-management-controller/user-management-controller";
import type { AdminUserResponse, ProfileResponse } from "@/api/generated/model";
import { Button, linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DataTable } from "@/components/admin/data-table";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { Pick } from "@/components/admin/pick";
import { formatDate } from "@/lib/format";
import { adminHref } from "../locations";
import { type Role, roleNames } from "../permissions";
import { problemText } from "../problems";
import { AddEmployeeDialog } from "./employee";
import {
  emailShape,
  roleMeans,
  rolesOffered,
  staffRole,
  standing,
  teamOf,
  teamProblem,
} from "./team-rules";

const everyone = { size: 200 };
const waiting = { size: 200, invited: true };

/** The team and who among them has not accepted their invitation yet. */
export function useTeam() {
  const all = useListUsers(everyone);
  const invited = useListUsers(waiting);
  return {
    team: all.data ? teamOf(all.data.data.content ?? []) : undefined,
    waiting: new Set(
      (invited.data?.data.content ?? []).map((person) => person.id),
    ),
    loading: all.isPending,
    error: all.error ?? undefined,
    retry: () => void all.refetch(),
  };
}

/** After any change to a person: read the team again. */
export function useRefreshTeam() {
  const queries = useQueryClient();
  return () =>
    queries.invalidateQueries({
      queryKey: getListUsersQueryKey().slice(0, 1),
    });
}

/** Invites a person by email, with a role the inviter may give. */
function InviteDialog({
  me,
  onInvited,
  onClose,
}: {
  me: ProfileResponse | undefined;
  onInvited: (person: AdminUserResponse) => void;
  onClose: () => void;
}) {
  const roles = rolesOffered(me);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("STAFF");
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({});
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function invite() {
    const found = {
      name: name.trim() ? undefined : "Enter the person’s name.",
      email: emailShape.test(email.trim())
        ? undefined
        : "Enter the person’s email address.",
    };
    setErrors(found);
    if (found.name || found.email) return;
    setBusy(true);
    setProblem(undefined);
    try {
      const { data } = await inviteUser({
        name: name.trim(),
        email: email.trim(),
        role,
      });
      onInvited(data);
    } catch (error) {
      setProblem(teamProblem(error) ?? problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      title="Invite a person"
      action="Send invitation"
      busyAction="Sending…"
      variant="dark"
      busy={busy}
      onClose={onClose}
      onConfirm={() => void invite()}
      fields={
        <>
          {problem ? (
            <Notice title="Not invited">
              <p>{problem}</p>
            </Notice>
          ) : null}
          <Field label="Name" error={errors.name}>
            {(field) => (
              <Input
                {...field}
                value={name}
                maxLength={100}
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Field label="Email address" error={errors.email}>
            {(field) => (
              <Input
                {...field}
                type="email"
                value={email}
                maxLength={254}
                autoComplete="off"
                onChange={(event) => setEmail(event.target.value)}
              />
            )}
          </Field>
          {roles.length > 1 ? (
            <Pick
              label="Role"
              value={role}
              onChange={setRole}
              options={roles.map((one) => ({
                value: one,
                label: roleNames[one],
              }))}
            />
          ) : null}
          <p className="text-ink2 text-sm">
            <b>{roleNames[role]}.</b> {roleMeans[role]}
          </p>
        </>
      }
    >
      <p>
        They get an email with a link to choose a password. The link works once,
        for a few days.
        {roles.length === 1
          ? " A manager invites staff. Only an owner invites a manager or an owner."
          : ""}
      </p>
    </ConfirmDialog>
  );
}

/** The Team tab: everyone on the staff, and the way to invite another. */
export function Team({
  me,
  locationId,
}: {
  me: ProfileResponse | undefined;
  /** The location the address keeps, carried to a person's page. */
  locationId: string | undefined;
}) {
  const { team, waiting: pending, loading, error, retry } = useTeam();
  const refresh = useRefreshTeam();
  const router = useRouter();
  const [inviting, setInviting] = useState(false);
  const [adding, setAdding] = useState(false);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const href = (person: AdminUserResponse) =>
    adminHref(`/settings/team/${person.id}`, locationId);

  return (
    <div className="grid max-w-4xl gap-4">
      <Card>
        <CardHead
          title="Team"
          sub="Everyone who works here, and how far their role lets them go."
        >
          {rolesOffered(me).length > 0 ? (
            <div className="flex flex-wrap gap-2">
              <Button small onClick={() => setInviting(true)}>
                Invite a person
              </Button>
              <Button variant="dark" small onClick={() => setAdding(true)}>
                Add an employee
              </Button>
            </div>
          ) : null}
        </CardHead>
        <DataTable<AdminUserResponse>
          label="Team"
          rows={team}
          rowKey={(row, index) => row.id ?? String(index)}
          loading={loading}
          error={error}
          onRetry={retry}
          empty="Nobody is on the team yet."
          columns={[
            {
              id: "name",
              header: "Person",
              cell: (row) => (
                <>
                  <Link
                    href={href(row)}
                    className="font-bold underline underline-offset-[3px]"
                  >
                    {row.name || row.email}
                  </Link>
                  {row.id === me?.id ? (
                    <span className="text-mut"> (you)</span>
                  ) : null}
                  <span className="text-mut block text-[13px] [overflow-wrap:anywhere]">
                    {row.email ?? "No email, tills only"}
                  </span>
                </>
              ),
            },
            {
              id: "role",
              header: "Role",
              cell: (row) => {
                const role = staffRole(row);
                return role ? roleNames[role] : "Other";
              },
            },
            {
              id: "status",
              header: "Status",
              cell: (row) => {
                const words = standing(row, pending.has(row.id));
                return (
                  <>
                    <Chip tone={words.tone}>{words.label}</Chip>
                    {words.label === "Invited" && row.invitedAt ? (
                      <span className="text-mut block text-[13px]">
                        Waiting since{" "}
                        {formatDate(row.invitedAt, zone, {
                          dateStyle: "medium",
                        })}
                      </span>
                    ) : null}
                  </>
                );
              },
            },
            {
              id: "open",
              header: "Open",
              hiddenHeader: true,
              cell: (row) => (
                <Link href={href(row)} className={linkClass}>
                  Open
                  <span className="sr-only"> {row.name || row.email}</span>
                </Link>
              ),
            },
          ]}
        />
      </Card>
      {adding ? (
        <AddEmployeeDialog
          me={me}
          locationId={locationId}
          onClose={() => setAdding(false)}
          onAdded={(person) => {
            setAdding(false);
            void refresh();
            router.push(`${href(person)}${locationId ? "&" : "?"}added=1`);
          }}
        />
      ) : null}
      {inviting ? (
        <InviteDialog
          me={me}
          onClose={() => setInviting(false)}
          onInvited={(person) => {
            setInviting(false);
            void refresh();
            // Their page is where an owner gives them their locations.
            router.push(`${href(person)}${locationId ? "&" : "?"}invited=1`);
          }}
        />
      ) : null}
    </div>
  );
}

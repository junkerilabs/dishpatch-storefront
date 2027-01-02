"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useListLocations } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import {
  assign,
  getLocationsQueryKey,
  unassign,
  useLocations,
} from "@/api/generated/endpoints/staff-location-controller/staff-location-controller";
import {
  changeUserRole,
  changeUserStatus,
  resetUserAuthenticator,
} from "@/api/generated/endpoints/user-management-controller/user-management-controller";
import type { AdminUserResponse, ProfileResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DetailList } from "@/components/admin/detail-list";
import { Check } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Pick } from "@/components/admin/pick";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatDate } from "@/lib/format";
import { platformName } from "@/lib/platform";
import { adminHref } from "../locations";
import { PayAccessCard, PayCard } from "../pay/pay-card";
import { atLeast, type Role, roleNames } from "../permissions";
import { problemText } from "../problems";
import { EmailCard, NumberCard, PinCard } from "./employee";
import { useRefreshTeam, useTeam } from "./team";
import {
  mayChangeRole,
  mayChangeStatus,
  mayResetCodeApp,
  roleMeans,
  rolesOffered,
  staffRole,
  standing,
  teamProblem,
  tillOnly,
} from "./team-rules";

const SIGNS_OUT =
  "It signs them out on every device at once, and they sign in again.";

/** A person's role, changed after a question that says it signs them out. */
function RoleCard({
  me,
  person,
  team,
}: {
  me: ProfileResponse | undefined;
  person: AdminUserResponse;
  team: readonly AdminUserResponse[];
}) {
  const current = staffRole(person);
  const allowed = mayChangeRole(me, person, team);
  const offered = rolesOffered(me);
  const refresh = useRefreshTeam();
  const [picked, setPicked] = useState<Role>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState<string>();
  const name = person.name || person.email || "This person";

  async function change() {
    if (!person.id || !picked) return;
    setBusy(true);
    setProblem(undefined);
    try {
      await changeUserRole(person.id, { role: picked });
      await refresh();
      setDone(`${name} is now ${roleNames[picked].toLowerCase()}.`);
      setPicked(undefined);
    } catch (error) {
      setProblem(teamProblem(error) ?? problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead title="Role" sub={current ? roleMeans[current] : undefined} />
      <div className="grid gap-3 px-4 pb-4">
        {done ? (
          <Notice tone="ok">
            <p>{done}</p>
          </Notice>
        ) : null}
        {tillOnly(person) ? (
          <p>
            <b>Staff.</b> They need an email before they can have another role.
          </p>
        ) : allowed.ok ? (
          <Pick
            label={`${name}’s role`}
            value={current}
            onChange={(role) => {
              setDone(undefined);
              setProblem(undefined);
              if (role !== current) setPicked(role);
            }}
            // Their present role is shown even where it cannot be given.
            options={(["STAFF", "MANAGER", "OWNER"] as const)
              .filter((role) => offered.includes(role) || role === current)
              .map((role) => ({
                value: role,
                label: roleNames[role],
                disabled: !offered.includes(role),
              }))}
          />
        ) : (
          <>
            <p>
              <b>{current ? roleNames[current] : "Other"}</b>
            </p>
            <p className="text-ink2 text-sm">{allowed.why}</p>
          </>
        )}
      </div>
      <ConfirmDialog
        open={Boolean(picked)}
        title={picked ? `Make ${name} ${roleNames[picked].toLowerCase()}?` : ""}
        action="Change role"
        busyAction="Changing…"
        variant="dark"
        busy={busy}
        onConfirm={() => void change()}
        onClose={() => {
          setPicked(undefined);
          setProblem(undefined);
        }}
        fields={
          problem ? (
            <Notice title="The role was not changed">
              <p>{problem}</p>
            </Notice>
          ) : undefined
        }
      >
        <p>
          <b>{picked ? roleNames[picked] : ""}.</b>{" "}
          {picked ? roleMeans[picked] : ""}
        </p>
        <p>{SIGNS_OUT}</p>
      </ConfirmDialog>
    </Card>
  );
}

/** The locations a person works at. Only an owner gives or takes one away. */
function LocationsCard({ person }: { person: AdminUserResponse }) {
  const id = person.id ?? "";
  const all = useListLocations({ size: 50 });
  const theirs = useLocations(id);
  const queries = useQueryClient();
  const [busy, setBusy] = useState<string>();
  const [failure, setFailure] = useState<unknown>();
  const name = person.name || person.email || "This person";

  if (staffRole(person) === "OWNER")
    return (
      <Card>
        <CardHead title="Locations" />
        <p className="px-4 pb-4">
          An owner works at every location. There is nothing to choose.
        </p>
      </Card>
    );

  const given = new Set(theirs.data?.data.locationIds ?? []);
  async function toggle(locationId: string, on: boolean) {
    setBusy(locationId);
    setFailure(undefined);
    try {
      await (on ? assign(locationId, id) : unassign(locationId, id));
      await queries.invalidateQueries({ queryKey: getLocationsQueryKey(id) });
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Card>
      <CardHead
        title="Locations"
        sub={`${name} sees and works with these locations only. A change counts at once.`}
      />
      <div className="grid gap-1 px-4 pb-4">
        {failure ? (
          <ProblemNotice title="The location was not changed" error={failure} />
        ) : null}
        {theirs.isError ? (
          <ProblemNotice
            title="Their locations could not be loaded"
            error={theirs.error}
            onRetry={() => void theirs.refetch()}
          />
        ) : theirs.isPending || all.isPending ? (
          <p role="status" className="text-mut">
            Loading locations…
          </p>
        ) : (
          <>
            {(all.data?.data.content ?? []).map((location) => (
              <Check
                key={location.id}
                label={location.name}
                checked={given.has(location.id ?? "")}
                disabled={Boolean(busy)}
                onChange={(event) =>
                  void toggle(location.id ?? "", event.target.checked)
                }
              />
            ))}
            {given.size === 0 ? (
              <Notice tone="warn" quiet>
                <p>
                  {name} has no location yet, so{" "}
                  {tillOnly(person)
                    ? "their PIN works on no till"
                    : "they see nothing after signing in"}
                  . Tick at least one.
                </p>
              </Notice>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}

const disableWords = (name: string) => ({
  title: "Access",
  nowOn: `Disabling keeps ${name}’s role and locations, and stops them signing in.`,
  nowOff: `${name} cannot sign in. Their role and locations are kept.`,
  on: "Enable account",
  off: "Disable account",
  askOn: `Enable ${name}’s account?`,
  askOff: `Disable ${name}’s account?`,
  turningOn: "Enabling…",
  turningOff: "Disabling…",
  meansOn:
    "They can sign in again with their password, with the role and locations they had.",
  meansOff:
    "They can no longer sign in. It signs them out on every device at once, and they stay out until the account is enabled again.",
});

/** The same for someone who only has a PIN: there is no account to speak of. */
const removeWords = (name: string) => ({
  title: "Remove",
  nowOn: `When ${name} no longer works here. Their hours stay on the time sheets.`,
  nowOff: `${name} was removed, so their PIN no longer works. Their hours are still on the time sheets.`,
  on: "Bring back",
  off: "Remove employee",
  askOn: `Bring ${name} back?`,
  askOff: `Remove ${name}?`,
  turningOn: "Bringing back…",
  turningOff: "Removing…",
  meansOn: "Their PIN works again at the locations they had.",
  meansOff:
    "Their PIN stops working at once. Their hours stay on the time sheets, and you can bring them back.",
});

/** Disables or enables a person's account, or removes an employee. */
function AccessCard({
  me,
  person,
  team,
}: {
  me: ProfileResponse | undefined;
  person: AdminUserResponse;
  team: readonly AdminUserResponse[];
}) {
  const allowed = mayChangeStatus(me, person, team);
  const refresh = useRefreshTeam();
  const disabled = person.status === "DISABLED";
  const [asking, setAsking] = useState(false);
  // What the question asks, kept while it closes: by then the account has
  // changed, and the words must not flip to the opposite.
  const [enabling, setEnabling] = useState(disabled);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const name = person.name || person.email || "This person";
  const words = tillOnly(person) ? removeWords(name) : disableWords(name);
  const ask = () => {
    setEnabling(disabled);
    setAsking(true);
  };

  async function change() {
    if (!person.id) return;
    setBusy(true);
    setProblem(undefined);
    try {
      await changeUserStatus(person.id, {
        status: enabling ? "ACTIVE" : "DISABLED",
      });
      await refresh();
      setAsking(false);
    } catch (error) {
      setProblem(teamProblem(error) ?? problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead
        title={words.title}
        sub={disabled ? words.nowOff : words.nowOn}
      />
      <div className="grid gap-2 px-4 pb-4">
        {allowed.ok ? (
          <div>
            <Button variant={disabled ? "dark" : "danger"} onClick={ask}>
              {disabled ? words.on : words.off}
            </Button>
          </div>
        ) : (
          <p className="text-ink2 text-sm">{allowed.why}</p>
        )}
      </div>
      <ConfirmDialog
        open={asking}
        title={enabling ? words.askOn : words.askOff}
        action={enabling ? words.on : words.off}
        busyAction={enabling ? words.turningOn : words.turningOff}
        variant={enabling ? "dark" : "danger"}
        busy={busy}
        onConfirm={() => void change()}
        onClose={() => {
          setAsking(false);
          setProblem(undefined);
        }}
        fields={
          problem ? (
            <Notice title="Not changed">
              <p>{problem}</p>
            </Notice>
          ) : undefined
        }
      >
        <p>{enabling ? words.meansOn : words.meansOff}</p>
      </ConfirmDialog>
    </Card>
  );
}

/** Takes a person's code app off after they lost their phone. */
function CodeAppCard({
  me,
  person,
}: {
  me: ProfileResponse | undefined;
  person: AdminUserResponse;
}) {
  const allowed = mayResetCodeApp(me, person);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState(false);
  const name = person.name || person.email || "This person";

  async function reset() {
    if (!person.id) return;
    setBusy(true);
    setProblem(undefined);
    try {
      await resetUserAuthenticator(person.id);
      setAsking(false);
      setDone(true);
    } catch (error) {
      setProblem(teamProblem(error) ?? problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="Sign-in code app"
        sub={`Reset it if ${name} lost their phone and has no recovery codes.`}
      />
      <div className="grid gap-3 px-4 pb-4">
        {done ? (
          <Notice tone="ok">
            <p>
              {name}’s code app is reset. They sign in with their password and
              can set it up again.
            </p>
          </Notice>
        ) : null}
        {allowed.ok ? (
          <div>
            <Button
              variant="danger"
              onClick={() => {
                setDone(false);
                setAsking(true);
              }}
            >
              Reset code app
            </Button>
          </div>
        ) : (
          <p className="text-ink2 text-sm">{allowed.why}</p>
        )}
      </div>
      <ConfirmDialog
        open={asking}
        title={`Reset ${name}’s code app?`}
        action="Reset code app"
        busyAction="Resetting…"
        busy={busy}
        onConfirm={() => void reset()}
        onClose={() => {
          setAsking(false);
          setProblem(undefined);
        }}
        fields={
          problem ? (
            <Notice title="Not reset">
              <p>{problem}</p>
            </Notice>
          ) : undefined
        }
      >
        <p>
          Make sure it is {name} who asked. Until they set it up again, their
          password alone signs them in.
        </p>
        <p>
          It signs them out on every device at once, and their recovery codes
          stop working.
        </p>
      </ConfirmDialog>
    </Card>
  );
}

/** One person on the team: who they are, their role, their locations and their access. */
export function PersonPage() {
  const id = useParams<{ id: string }>().id;
  const params = useSearchParams();
  const [emailed, setEmailed] = useState(false);
  const refresh = useRefreshTeam();
  const session = useSession();
  const me = session.status === "signedIn" ? session.profile : undefined;
  const { team, waiting, loading, error, retry } = useTeam();
  const person = team?.find((one) => one.id === id);
  const back = adminHref("/settings", params.get("location") ?? undefined);
  const teamHref = `${back}${back.includes("?") ? "&" : "?"}tab=team`;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const crumb = (
    <nav aria-label="Breadcrumb" className="text-sm">
      <Link href={teamHref} className="underline underline-offset-[3px]">
        Team
      </Link>
      <span className="text-mut">
        {" "}
        / {person?.name || person?.email || "Person"}
      </span>
    </nav>
  );

  if (!person)
    return (
      <PageMain>
        {crumb}
        <PageHeader title="Person" />
        {loading ? (
          <p role="status" className="text-mut">
            Loading…
          </p>
        ) : error ? (
          <ProblemNotice
            title="The team could not be loaded"
            error={error}
            onRetry={retry}
          />
        ) : (
          <Notice tone="info" quiet title="Person not found">
            <p>
              There is no such person on the team, or they work at locations
              that are not yours.
            </p>
          </Notice>
        )}
      </PageMain>
    );

  const isWaiting = waiting.has(person.id);
  const words = standing(person, isWaiting);
  const role = staffRole(person);
  const working = person.status === "ACTIVE";
  return (
    <PageMain>
      {crumb}
      <PageHeader
        title={person.name || person.email}
        sub={
          <>
            {role ? roleNames[role] : "Other"} ·{" "}
            <Chip tone={words.tone}>{words.label}</Chip>
            {person.id === me?.id ? " · This is you" : ""}
          </>
        }
      />
      {params.get("added") && tillOnly(person) && working ? (
        <Notice tone="ok" title="Employee added">
          <p>
            Tell {person.name} their PIN. They enter it on the till to clock in
            and take orders.
          </p>
        </Notice>
      ) : null}
      {(params.get("invited") || emailed) && person.email ? (
        <Notice tone="ok" title="Invitation sent">
          <p>
            {person.email} gets an email with a link to choose a password.
            {atLeast(me, "OWNER") && role !== "OWNER"
              ? " Give them their locations below, so they see something when they sign in."
              : ""}
          </p>
        </Notice>
      ) : null}
      <div className="grid max-w-3xl gap-4">
        <Card>
          <CardHead title="Details" />
          <DetailList
            rows={[
              ["Name", person.name || "Not given"],
              ["Email", person.email ?? "None, they only use the tills"],
              ...(isWaiting
                ? ([
                    [
                      "Invitation",
                      `Waiting since ${formatDate(person.invitedAt, zone, { dateStyle: "long" }) || "it was sent"}. They have not chosen a password yet. A restaurant cannot send an invitation again or withdraw it: ask ${platformName}.`,
                    ],
                  ] as [string, string][])
                : []),
            ]}
          />
        </Card>
        <RoleCard me={me} person={person} team={team ?? []} />
        {atLeast(me, "OWNER") ? <LocationsCard person={person} /> : null}
        {working ? <PinCard me={me} person={person} /> : null}
        <NumberCard me={me} person={person} onSaved={() => void refresh()} />
        {me?.seesPay && role ? <PayCard me={me} person={person} /> : null}
        {atLeast(me, "OWNER") && role === "MANAGER" ? (
          <PayAccessCard person={person} />
        ) : null}
        {working && tillOnly(person) ? (
          <EmailCard
            person={person}
            onInvited={() => {
              setEmailed(true);
              void refresh();
            }}
          />
        ) : null}
        {isWaiting || tillOnly(person) ? null : (
          <CodeAppCard me={me} person={person} />
        )}
        <AccessCard me={me} person={person} team={team ?? []} />
      </div>
    </PageMain>
  );
}

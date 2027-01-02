"use client";

import { useState } from "react";
import {
  addEmployee,
  changeEmployeeNumber,
  changeUserPin,
  giveUserEmail,
} from "@/api/generated/endpoints/user-management-controller/user-management-controller";
import type {
  AdminUserResponse,
  LocationSummary,
  ProfileResponse,
} from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { useMyLocations } from "../locations";
import { problemText } from "../problems";
import { pinProblem } from "../settings/settings-rules";
import {
  emailShape,
  mayChangeNumber,
  mayChangePin,
  PIN_TEXT,
  pinShape,
  teamProblem,
} from "./team-rules";

// People who only use the tills: added with a name and a PIN, without an
// email. Whoever sets a PIN tells it to the person, so it is typed in plain
// sight here, and the backend never shows it again.

const pinInput = {
  inputMode: "numeric",
  maxLength: 6,
  autoComplete: "off",
} as const;

/** Adds an employee with a name, a PIN and the place they work at. */
export function AddEmployeeDialog({
  me,
  locationId,
  onAdded,
  onClose,
}: {
  me: ProfileResponse | undefined;
  /** The location the page is at, offered first. */
  locationId: string | undefined;
  onAdded: (person: AdminUserResponse) => void;
  onClose: () => void;
}) {
  const { locations } = useMyLocations(me);
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [picked, setPicked] = useState(locationId);
  const [errors, setErrors] = useState<{ name?: string; pin?: string }>({});
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const place =
    locations.find((one: LocationSummary) => one.id === picked) ?? locations[0];

  async function add() {
    const found = {
      name: name.trim() ? undefined : "Enter the person’s name.",
      pin: pinShape.test(pin) ? undefined : PIN_TEXT,
    };
    setErrors(found);
    setProblem(undefined);
    if (found.name || found.pin || !place?.id) return;
    setBusy(true);
    try {
      const { data } = await addEmployee({
        name: name.trim(),
        pin,
        locationId: place.id,
      });
      onAdded(data);
    } catch (error) {
      const refused = pinProblem(error);
      if (refused) setErrors({ pin: refused });
      else setProblem(teamProblem(error) ?? problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      title="Add an employee"
      action="Add employee"
      busyAction="Adding…"
      variant="dark"
      busy={busy}
      disabled={!place}
      onClose={onClose}
      onConfirm={() => void add()}
      fields={
        <>
          {problem ? (
            <Notice title="Not added">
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
          <Field
            label="PIN"
            hint="4 to 6 digits. Tell it to them."
            error={errors.pin}
          >
            {(field) => (
              <Input
                {...field}
                {...pinInput}
                value={pin}
                onChange={(event) => setPin(event.target.value)}
              />
            )}
          </Field>
          {locations.length > 1 ? (
            <Field label="Works at">
              {(field) => (
                <Select
                  {...field}
                  value={place?.id ?? ""}
                  onChange={(event) => setPicked(event.target.value)}
                >
                  {locations.map((one) => (
                    <option key={one.id} value={one.id}>
                      {one.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
        </>
      }
    >
      <p>
        They enter the PIN on the till to clock in and take orders. They need no
        email, and can’t sign in to this admin.
      </p>
    </ConfirmDialog>
  );
}

/** Gives a person another PIN for the tills. */
export function PinCard({
  me,
  person,
}: {
  me: ProfileResponse | undefined;
  person: AdminUserResponse;
}) {
  const allowed = mayChangePin(me, person);
  const [asking, setAsking] = useState(false);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState(false);
  const name = person.name || person.email || "This person";

  function close() {
    setAsking(false);
    setPin("");
    setRefused(undefined);
    setProblem(undefined);
  }

  async function change() {
    setProblem(undefined);
    setRefused(pinShape.test(pin) ? undefined : PIN_TEXT);
    if (!person.id || !pinShape.test(pin)) return;
    setBusy(true);
    try {
      await changeUserPin(person.id, { pin });
      close();
      setDone(true);
    } catch (error) {
      const why = pinProblem(error);
      if (why) setRefused(why);
      else setProblem(teamProblem(error) ?? problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="Till PIN"
        sub={`What ${name} enters on the till. Change it if they forgot it or someone else knows it.`}
      />
      <div className="grid gap-3 px-4 pb-4">
        {done ? (
          <Notice tone="ok">
            <p>PIN changed. Tell {name} the new one.</p>
          </Notice>
        ) : null}
        {allowed.ok ? (
          <div>
            <Button
              onClick={() => {
                setDone(false);
                setAsking(true);
              }}
            >
              Change PIN
            </Button>
          </div>
        ) : (
          <p className="text-ink2 text-sm">{allowed.why}</p>
        )}
      </div>
      <ConfirmDialog
        open={asking}
        title={`Change ${name}’s PIN`}
        action="Save PIN"
        busyAction="Saving…"
        variant="dark"
        busy={busy}
        onConfirm={() => void change()}
        onClose={close}
        fields={
          <>
            {problem ? (
              <Notice title="The PIN was not changed">
                <p>{problem}</p>
              </Notice>
            ) : null}
            <Field label="New PIN" hint="4 to 6 digits." error={refused}>
              {(field) => (
                <Input
                  {...field}
                  {...pinInput}
                  value={pin}
                  onChange={(event) => setPin(event.target.value)}
                />
              )}
            </Field>
          </>
        }
      >
        <p>The old PIN stops working at once.</p>
      </ConfirmDialog>
    </Card>
  );
}

/** The number that payroll knows a person by, for the time sheet's file. */
export function NumberCard({
  me,
  person,
  onSaved,
}: {
  me: ProfileResponse | undefined;
  person: AdminUserResponse;
  onSaved: () => void;
}) {
  const allowed = mayChangeNumber(me, person);
  const [number, setNumber] = useState(person.employeeNumber ?? "");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string>();
  const [done, setDone] = useState(false);
  const wanted = number.trim();

  async function save() {
    if (!person.id) return;
    setBusy(true);
    setRefused(undefined);
    setDone(false);
    try {
      await changeEmployeeNumber(
        person.id,
        wanted ? { employeeNumber: wanted } : {},
      );
      setNumber(wanted);
      setDone(true);
      onSaved();
    } catch (error) {
      setRefused(teamProblem(error) ?? problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="Employee number"
        sub="What your payroll knows them by. It can go into the time sheet’s file."
      />
      <div className="grid gap-3 px-4 pb-4">
        {done ? (
          <Notice tone="ok">
            <p>{wanted ? "Number saved." : "Number removed."}</p>
          </Notice>
        ) : null}
        {allowed.ok ? (
          <form
            noValidate
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <Field label="Number" error={refused}>
              {(field) => (
                <Input
                  {...field}
                  value={number}
                  maxLength={32}
                  autoComplete="off"
                  onChange={(event) => setNumber(event.target.value)}
                />
              )}
            </Field>
            <Button
              type="submit"
              disabled={busy || wanted === (person.employeeNumber ?? "")}
            >
              {busy ? "Saving…" : "Save number"}
            </Button>
          </form>
        ) : (
          <p className="text-ink2 text-sm">
            {person.employeeNumber ?? "None yet."} {allowed.why}
          </p>
        )}
      </div>
    </Card>
  );
}

/** Gives an employee who has no email one, so they can sign in to the admin. */
export function EmailCard({
  person,
  onInvited,
}: {
  person: AdminUserResponse;
  onInvited: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const name = person.name || "This person";

  async function give() {
    const found = emailShape.test(email.trim())
      ? undefined
      : "Enter the person’s email address.";
    setWrong(found);
    setProblem(undefined);
    if (found || !person.id) return;
    setBusy(true);
    try {
      await giveUserEmail(person.id, { email: email.trim() });
      setAsking(false);
      onInvited();
    } catch (error) {
      setProblem(teamProblem(error) ?? problemText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="Email"
        sub={`${name} has no email, so they only use the tills.`}
      />
      <div className="px-4 pb-4">
        <Button onClick={() => setAsking(true)}>Add an email</Button>
      </div>
      <ConfirmDialog
        open={asking}
        title={`Add ${name}’s email`}
        action="Send invitation"
        busyAction="Sending…"
        variant="dark"
        busy={busy}
        onConfirm={() => void give()}
        onClose={() => {
          setAsking(false);
          setWrong(undefined);
          setProblem(undefined);
        }}
        fields={
          <>
            {problem ? (
              <Notice title="Not invited">
                <p>{problem}</p>
              </Notice>
            ) : null}
            <Field label="Email address" error={wrong}>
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
          </>
        }
      >
        <p>
          They get an email with a link to choose a password, and can then sign
          in to this admin. Their PIN stays the same.
        </p>
      </ConfirmDialog>
    </Card>
  );
}

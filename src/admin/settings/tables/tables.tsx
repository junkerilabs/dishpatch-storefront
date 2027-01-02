"use client";

import { MinusIcon, PlusIcon } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { useListOrders } from "@/api/generated/endpoints/order-controller/order-controller";
import { useListTableSittings } from "@/api/generated/endpoints/table-sitting-controller/table-sitting-controller";
import type {
  DiningSetupRequest,
  DiningSetupResponse,
  TableServiceSettings,
} from "@/api/generated/model";
import { Button, IconButton, LinkButton } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Segmented } from "@/components/admin/segmented";
import { Switch } from "@/components/admin/switch";
import { refused, useSave } from "../../menu/menu-dialogs";
import { openStatuses, tableLabel } from "../../orders/order-rules";
import { useUnsavedChanges } from "../../use-unsaved-changes";
import { FloorPlan } from "./floor-plan";
import { ChargeDialog, CoursesDialog } from "./table-dialogs";
import {
  changeTable,
  chargeWords,
  cutOff,
  keepsSizes,
  type Limits,
  minutesMax,
  moveToRoom,
  newRoom,
  newTable,
  PlanChanged,
  type PlanRoom,
  type PlanTable,
  planProblem,
  resizeRoom,
  roomLimits,
  roomNameMax,
  roomNameProblem,
  roomsMax,
  roomsOf,
  roomsRequest,
  type Shape,
  type Size,
  seatsMax,
  setupOf,
  shapes,
  stepped,
  tableLimits,
  tableNameMax,
  tablesProblem,
  withoutTable,
} from "./table-rules";
import { type ChangeSetup, useDiningSetup } from "./use-dining-setup";

const serviceOf = ({ service }: DiningSetupResponse): TableServiceSettings =>
  service ?? {
    askGuests: true,
    seats: true,
    courses: true,
    longAfterMinutes: 60,
    tooLongAfterMinutes: 90,
  };

type Asking = "room" | "rename" | "remove-room" | "courses" | "charge";

/**
 * A location's rooms and tables as staff see them on the till, and how a
 * table is served (KAN-485), from the board "Admin: tables".
 */
export function Tables({
  locationId,
  locationName,
}: {
  locationId: string;
  locationName: string;
}) {
  const { read, loading, error, reload, change } = useDiningSetup(locationId);
  const [asking, setAsking] = useState<Asking>();
  const direct = useSave(() => {}, tablesProblem);

  if (error)
    return (
      <ProblemNotice
        title="The tables could not be loaded"
        error={error}
        onRetry={() => void reload()}
      />
    );
  if (loading || !read)
    return (
      <p role="status" className="text-mut">
        Loading the tables…
      </p>
    );

  const save = (edit: (setup: DiningSetupRequest) => DiningSetupRequest) =>
    direct.save(() => change(edit));
  const service = serviceOf(read);
  const serve = (next: Partial<TableServiceSettings>) =>
    void save((now) => ({
      ...now,
      service: { ...serviceOf(now as DiningSetupResponse), ...next },
    }));
  const on = read.tablesOn ?? false;
  const courses = (read.courses ?? []).map(({ name }) => name).join(", ");

  return (
    <div className="grid max-w-[1040px] gap-5">
      <Card className="flex items-center justify-between gap-4 px-5 py-3">
        <div>
          <h2 className="text-[17px] font-bold">Serve guests at tables</h2>
          <p className="text-mut text-sm">
            {on
              ? "The till opens with the rooms below."
              : "While it is off, the till takes every order at the counter and shows no tables."}
          </p>
        </div>
        <Switch
          label="Serve guests at tables"
          checked={on}
          disabled={direct.busy}
          onClick={() => void save((now) => ({ ...now, tablesOn: !on }))}
        />
      </Card>
      {refused(direct.problem)}
      <Layout
        read={read}
        locationId={locationId}
        locationName={locationName}
        change={change}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card aria-labelledby="serve-title" className="px-5 pt-4 pb-2">
          <h3 id="serve-title" className="pb-2.5 text-[17px] font-bold">
            When staff serve a table
          </h3>
          <Row
            title="Ask how many guests"
            text="Before the first dish."
            checked={service.askGuests}
            busy={direct.busy}
            onClick={() => serve({ askGuests: !service.askGuests })}
          />
          <Row
            title="Put dishes on seats"
            text="Staff can split the bill by seat."
            checked={service.seats}
            busy={direct.busy}
            onClick={() => serve({ seats: !service.seats })}
          />
          <Row
            title="Send food in courses"
            text={courses || "No courses yet."}
            checked={service.courses}
            busy={direct.busy}
            onClick={() => serve({ courses: !service.courses })}
          >
            <LinkButton onClick={() => setAsking("courses")}>
              Change the courses
            </LinkButton>
          </Row>
          <Row
            title="Service charge for a large group"
            text={chargeWords(setupOf(read).serviceCharge)}
            checked={read.serviceCharge !== undefined}
            busy={direct.busy}
            onClick={() =>
              read.serviceCharge
                ? void save(({ serviceCharge: _, ...now }) => now)
                : setAsking("charge")
            }
          >
            {read.serviceCharge ? (
              <LinkButton onClick={() => setAsking("charge")}>
                Change the service charge
              </LinkButton>
            ) : null}
          </Row>
        </Card>
        <LongStay service={service} change={change} />
      </div>
      {asking === "courses" ? (
        <CoursesDialog
          locationId={locationId}
          courses={setupOf(read).courses}
          change={change}
          onClose={() => setAsking(undefined)}
        />
      ) : null}
      {asking === "charge" ? (
        <ChargeDialog
          charge={setupOf(read).serviceCharge}
          change={change}
          onClose={() => setAsking(undefined)}
        />
      ) : null}
    </div>
  );
}

function Row({
  title,
  text,
  checked,
  busy,
  onClick,
  children,
}: {
  title: string;
  text: string;
  checked: boolean;
  busy: boolean;
  onClick: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="border-line flex items-center justify-between gap-4 border-t py-3">
      <div>
        <b className="block text-[15px]">{title}</b>
        <span className="text-mut block text-sm">{text}</span>
        {children}
      </div>
      <Switch
        label={title}
        checked={checked}
        disabled={busy}
        onClick={onClick}
      />
    </div>
  );
}

/** The rooms, drawn from above, with the table that is being changed. */
function Layout({
  read,
  locationId,
  locationName,
  change,
}: {
  read: DiningSetupResponse;
  locationId: string;
  locationName: string;
  change: ChangeSetup;
}) {
  /** Each state of the plan since it was last saved, the newest last. */
  const [steps, setSteps] = useState<PlanRoom[][]>([]);
  /** The saved rooms that the first change was made to. */
  const base = useRef("");
  const [roomKey, setRoomKey] = useState<string>();
  const [chosen, setChosen] = useState<string>();
  const [asking, setAsking] = useState<Asking>();
  const made = useRef(0);
  const [why, setWhy] = useState<string>();
  /** The table that keeps the room from getting smaller. */
  const [stuck, setStuck] = useState<string>();
  const { busy, problem, save } = useSave(() => {
    setSteps([]);
    setChosen(undefined);
  }, tablesProblem);
  useUnsavedChanges(steps.length > 0);
  const taken = useTaken(locationId);

  const saved = JSON.stringify(setupOf(read).rooms);
  const rooms = steps.at(-1) ?? roomsOf(read);
  const at = Math.max(
    0,
    rooms.findIndex(({ key }) => key === roomKey),
  );
  const room = rooms[at];
  const table = room?.tables.find(({ key }) => key === chosen);
  const key = () => `new-${made.current++}`;
  const sizes = keepsSizes(read);

  function step(next: PlanRoom[]) {
    if (steps.length === 0) base.current = saved;
    setSteps([...steps, next]);
    setWhy(undefined);
    setStuck(undefined);
  }
  const edit = (values: Partial<PlanTable>) => {
    if (table) step(changeTable(rooms, table.key, values));
  };
  function add(next: PlanTable) {
    if (!room) return;
    step(
      rooms.map((one) =>
        one === room ? { ...one, tables: [...one.tables, next] } : one,
      ),
    );
    setChosen(next.key);
  }
  function resize(size: Size) {
    if (!room) return;
    const last = cutOff(room, size);
    const smaller = size.width < room.width || size.height < room.height;
    if (smaller && last) {
      setChosen(last.key);
      return setStuck(tableLabel(last.name) || "A table");
    }
    step(resizeRoom(rooms, room.key, size));
  }
  function submit() {
    const found = planProblem(rooms);
    setWhy(found?.text);
    if (found) {
      if (!found.key) return;
      setRoomKey(
        rooms.find(({ tables }) => tables.some((one) => one.key === found.key))
          ?.key,
      );
      return setChosen(found.key);
    }
    void save(() =>
      change((now) => {
        if (JSON.stringify(now.rooms) !== base.current) throw new PlanChanged();
        return {
          ...now,
          rooms: roomsRequest(rooms, sizes && now.rooms.length > 0),
        };
      }),
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div>
          <h2 className="font-heading text-xl leading-[1.08] font-extrabold tracking-[-0.025em]">
            Tables
          </h2>
          <p className="text-mut mt-1">
            {locationName} · the rooms and tables staff see on the till
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            disabled={steps.length === 0 || busy}
            onClick={() => {
              setSteps(steps.slice(0, -1));
              setWhy(undefined);
              setStuck(undefined);
            }}
          >
            Undo
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={steps.length === 0}
            onClick={submit}
          >
            Save the layout
          </Button>
        </div>
      </div>
      {refused(why ?? problem)}
      <Card aria-label="Layout" className="overflow-hidden">
        <div className="border-line flex items-center justify-between gap-2 border-b pr-4">
          <div
            role="tablist"
            aria-label="Rooms"
            className="flex overflow-x-auto pl-1.5"
          >
            {rooms.map((one, index) => (
              <button
                key={one.key}
                type="button"
                role="tab"
                aria-selected={index === at}
                onClick={() => {
                  setRoomKey(one.key);
                  setChosen(undefined);
                  setStuck(undefined);
                }}
                className="aria-selected:border-acc text-ink2 aria-selected:text-ink inline-flex min-h-[50px] cursor-pointer items-center gap-2 border-0 border-b-[3px] border-transparent bg-transparent px-4 text-base font-bold whitespace-nowrap"
              >
                {one.name}
                <span className="bg-soft rounded-full px-2 py-0.5 text-sm">
                  {one.tables.length}
                </span>
              </button>
            ))}
          </div>
          <Button
            variant="ghost"
            className="flex-none"
            disabled={rooms.length >= roomsMax}
            onClick={() => setAsking("room")}
          >
            <PlusIcon aria-hidden="true" className="size-[18px]" />
            Add a room
          </Button>
        </div>
        {room ? (
          <div className="grid lg:grid-cols-[minmax(0,1fr)_284px]">
            <div className="border-line min-w-0 lg:border-r">
              <FloorPlan
                label={`Plan of ${room.name}`}
                room={room}
                tables={room.tables}
                chosen={chosen}
                sizes={sizes}
                onChoose={setChosen}
                onChange={(changed, to) =>
                  step(changeTable(rooms, changed, to))
                }
              />
              <div className="border-line flex flex-wrap items-center gap-2 border-t px-4 py-3">
                <b className="pr-1 text-[15px]">Add a table</b>
                {shapes.map(({ value, label }) => (
                  <Button
                    key={value}
                    onClick={() =>
                      add(newTable(rooms, room, key(), { shape: value }))
                    }
                  >
                    <PlusIcon aria-hidden="true" className="size-[18px]" />
                    {label}
                  </Button>
                ))}
              </div>
              {sizes ? (
                <div className="border-line flex flex-wrap items-end gap-x-4 gap-y-2.5 border-t px-4 py-3">
                  <b className="self-center pr-1 text-[15px]">Room size</b>
                  <SizeControl
                    of="room"
                    size={room}
                    limits={roomLimits}
                    onSize={resize}
                  />
                  {stuck ? (
                    <p
                      role="alert"
                      className="text-badtx w-full text-sm font-semibold"
                    >
                      {stuck} stands there. Move it in, then make the room
                      smaller.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
            {table ? (
              <TableForm
                key={table.key}
                table={table}
                rooms={rooms}
                room={room}
                sizes={sizes}
                guests={table.id !== undefined && taken.has(table.id)}
                onEdit={edit}
                onRoom={(to) => {
                  step(moveToRoom(rooms, table.key, to));
                  setRoomKey(to);
                }}
                onCopy={() => add(newTable(rooms, room, key(), table))}
                onRemove={() => {
                  step(withoutTable(rooms, table.key));
                  setChosen(undefined);
                }}
              />
            ) : (
              <div className="grid content-start gap-3 p-4">
                <h3 className="text-[17px] font-bold">{room.name}</h3>
                <p className="text-mut text-sm">
                  Choose a table to change it, or drag it to its place.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => setAsking("rename")}>
                    Rename the room
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() => setAsking("remove-room")}
                  >
                    Remove the room
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="p-5">
            <Notice
              tone="info"
              title={`${locationName} has no rooms yet`}
              quiet
            >
              <p>
                Add one for each part of the restaurant where guests sit, such
                as Dining room or Patio. Then place its tables as they stand.
              </p>
            </Notice>
          </div>
        )}
      </Card>
      {asking === "room" || (asking === "rename" && room) ? (
        <RoomDialog
          name={asking === "rename" ? room?.name : undefined}
          others={rooms.filter((one) => asking === "room" || one !== room)}
          onClose={() => setAsking(undefined)}
          onDone={(name) => {
            setAsking(undefined);
            if (asking === "rename")
              return step(
                rooms.map((one) => (one === room ? { ...one, name } : one)),
              );
            const next = newRoom(key(), name);
            const first = newTable(rooms, next, key(), { shape: "SQUARE" });
            step([...rooms, { ...next, tables: [first] }]);
            setRoomKey(next.key);
            setChosen(undefined);
          }}
        />
      ) : null}
      {asking === "remove-room" && room ? (
        <ConfirmDialog
          open
          title={`Remove ${room.name}?`}
          action="Remove the room"
          busyAction="Removing…"
          busy={false}
          disabled={room.tables.some(({ id }) => id && taken.has(id))}
          onClose={() => setAsking(undefined)}
          onConfirm={() => {
            step(rooms.filter((one) => one !== room));
            setAsking(undefined);
          }}
        >
          <p>
            {room.tables.some(({ id }) => id && taken.has(id))
              ? "Guests sit there now. Wait until they left."
              : `It and its ${room.tables.length} ${room.tables.length === 1 ? "table" : "tables"} are gone from the till once you save the layout. Past orders keep their table's name.`}
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

/** The tables where guests are now, which can't be taken away. */
function useTaken(locationId: string): ReadonlySet<string> {
  const refetch = { query: { refetchInterval: 30_000 } };
  const orders = useListOrders(
    { statuses: [...openStatuses], locationId, size: 100 },
    refetch,
  );
  const sittings = useListTableSittings(locationId, refetch);
  return new Set([
    ...(orders.data?.data.orders ?? []).flatMap(({ table }) => table?.id ?? []),
    ...(sittings.data?.data ?? []).flatMap(({ tableId }) => tableId ?? []),
  ]);
}

/** A number with a button on each side of it. */
function Stepper({
  label,
  less,
  more,
  onLess,
  onMore,
  children,
}: {
  label: string;
  less: string;
  more: string;
  /** None when it goes no further. */
  onLess: (() => void) | undefined;
  onMore: (() => void) | undefined;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <span id={id} className="text-[13px] font-bold">
        {label}
      </span>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out inline here */}
      <div
        role="group"
        aria-labelledby={id}
        className="border-line bg-card inline-flex w-fit items-center rounded-md border"
      >
        <IconButton
          label={less}
          className="border-0"
          disabled={!onLess}
          onClick={onLess}
        >
          <MinusIcon aria-hidden="true" />
        </IconButton>
        <output className="min-w-11 text-center text-lg font-bold">
          {children}
        </output>
        <IconButton
          label={more}
          className="border-0"
          disabled={!onMore}
          onClick={onMore}
        >
          <PlusIcon aria-hidden="true" />
        </IconButton>
      </div>
    </div>
  );
}

/** Makes a table or a room larger and smaller, whole or by one side. */
function SizeControl({
  of,
  size,
  limits,
  round = false,
  onSize,
}: {
  of: "table" | "room";
  size: Size;
  limits: Limits;
  /** As wide as it is high, whatever happens. */
  round?: boolean;
  onSize: (size: Size) => void;
}) {
  const to = (by: 1 | -1, side?: keyof Size) => {
    const next = stepped(size, by, limits, side && [side]);
    const same = next.width === size.width && next.height === size.height;
    return same ? undefined : () => onSize(next);
  };
  const side = (
    name: keyof Size,
    label: string,
    less: string,
    more: string,
  ) => (
    <Stepper
      label={label}
      less={`Make the ${of} ${less}`}
      more={`Make the ${of} ${more}`}
      onLess={to(-1, name)}
      onMore={to(1, name)}
    >
      {size[name]}%
    </Stepper>
  );
  if (round)
    return (
      <Stepper
        label="Size"
        less={`Make the ${of} smaller`}
        more={`Make the ${of} larger`}
        onLess={to(-1)}
        onMore={to(1)}
      >
        {size.width}%
      </Stepper>
    );
  return (
    <>
      <div className="flex gap-2">
        <Button
          aria-label={`Make the ${of} smaller`}
          disabled={!to(-1)}
          onClick={to(-1)}
        >
          Smaller
        </Button>
        <Button
          aria-label={`Make the ${of} larger`}
          disabled={!to(1)}
          onClick={to(1)}
        >
          Larger
        </Button>
      </div>
      {side("width", "Width", "narrower", "wider")}
      {side("height", "Height", "lower", "higher")}
    </>
  );
}

function TableForm({
  table,
  rooms,
  room,
  sizes,
  guests,
  onEdit,
  onRoom,
  onCopy,
  onRemove,
}: {
  table: PlanTable;
  rooms: readonly PlanRoom[];
  room: PlanRoom;
  /** Whether its size can be changed. */
  sizes: boolean;
  /** Whether guests sit there now. */
  guests: boolean;
  onEdit: (values: Partial<PlanTable>) => void;
  onRoom: (key: string) => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const [name, setName] = useState(table.name);
  const seat = (by: number) => onEdit({ seats: table.seats + by });
  return (
    <div className="grid content-start gap-3.5 p-4">
      <h3 className="text-[17px] font-bold">
        {tableLabel(table.name) || "Table"}
      </h3>
      <Field label="Name">
        {(props) => (
          <Input
            {...props}
            value={name}
            maxLength={tableNameMax}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
            // One step to undo for a name, and not one for each letter.
            onBlur={() =>
              name.trim() !== table.name && onEdit({ name: name.trim() })
            }
          />
        )}
      </Field>
      <Stepper
        label="Seats"
        less="One seat less"
        more="One seat more"
        onLess={table.seats > 1 ? () => seat(-1) : undefined}
        onMore={table.seats < seatsMax ? () => seat(1) : undefined}
      >
        {table.seats}
      </Stepper>
      <div className="grid gap-1.5">
        <span className="text-[13px] font-bold">Shape</span>
        <Segmented<Shape>
          label="Shape"
          options={shapes}
          value={table.shape}
          onChange={(shape) => onEdit({ shape })}
        />
      </div>
      {sizes ? (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <SizeControl
            of="table"
            size={
              table.shape === "ROUND"
                ? { width: table.width, height: table.width }
                : table
            }
            limits={tableLimits(table, room)}
            round={table.shape === "ROUND"}
            onSize={onEdit}
          />
        </div>
      ) : null}
      <Field label="Room">
        {(props) => (
          <Select
            {...props}
            value={room.key}
            onChange={(event) => onRoom(event.target.value)}
          >
            {rooms.map((one) => (
              <option key={one.key} value={one.key}>
                {one.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <p className="text-mut text-sm">
        Drag the table to place it, or move it with the arrow keys.
        {sizes ? " Drag its corner to make it larger or smaller." : null}
      </p>
      <div className="flex gap-2">
        <Button onClick={onCopy}>Copy</Button>
        <Button variant="danger" disabled={guests} onClick={onRemove}>
          Remove
        </Button>
      </div>
      <p className="text-mut text-sm">
        {guests
          ? "Guests sit here now, so it can’t be removed."
          : "A table with guests can’t be removed."}{" "}
        Past orders keep its name.
      </p>
    </div>
  );
}

function RoomDialog({
  name: first = "",
  others,
  onDone,
  onClose,
}: {
  /** The name it has; none for a new room. */
  name?: string;
  others: readonly PlanRoom[];
  onDone: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(first);
  const [error, setError] = useState<string>();
  return (
    <ConfirmDialog
      open
      title={first ? `Rename ${first}` : "Add a room"}
      action={first ? "Save name" : "Add the room"}
      busyAction="Saving…"
      variant="dark"
      busy={false}
      onClose={onClose}
      onConfirm={() => {
        const problem = roomNameProblem(name, others);
        if (problem) return setError(problem);
        onDone(name.trim());
      }}
      fields={
        <Field label="Name" hint="Such as Dining room or Patio." error={error}>
          {(props) => (
            <Input
              {...props}
              value={name}
              maxLength={roomNameMax}
              autoComplete="off"
              onChange={(event) => {
                setName(event.target.value);
                setError(undefined);
              }}
            />
          )}
        </Field>
      }
    >
      <p>Staff see it on the till, above its tables.</p>
    </ConfirmDialog>
  );
}

/** After how long a table's time stands out on the till. */
function LongStay({
  service,
  change,
}: {
  service: TableServiceSettings;
  change: ChangeSetup;
}) {
  const [typed, setTyped] = useState<{ long: string; tooLong: string }>();
  const shown = typed ?? {
    long: `${service.longAfterMinutes}`,
    tooLong: `${service.tooLongAfterMinutes}`,
  };
  const [error, setError] = useState<string>();
  const { busy, problem, save } = useSave(
    () => setTyped(undefined),
    tablesProblem,
  );
  useUnsavedChanges(typed !== undefined);
  const box = (name: "long" | "tooLong", label: string, wrong?: string) => (
    <Field label={label} error={wrong}>
      {(props) => (
        <span className="flex items-center gap-2">
          <Input
            {...props}
            className="w-[110px]"
            inputMode="numeric"
            value={shown[name]}
            onChange={(event) => {
              setTyped({ ...shown, [name]: event.target.value });
              setError(undefined);
            }}
          />
          <b className="text-[13px]">minutes</b>
        </span>
      )}
    </Field>
  );
  return (
    <Card className="p-5 pt-4">
      <form
        noValidate
        className="grid gap-3.5"
        onSubmit={(event) => {
          event.preventDefault();
          const [long = 0, tooLong = 0] = [shown.long, shown.tooLong].map(
            (text) => (/^\d+$/.test(text.trim()) ? Number(text) : 0),
          );
          if (long < 1 || tooLong <= long || tooLong > minutesMax)
            return setError(
              `Use whole minutes, up to ${minutesMax}, and a later time for red than for yellow.`,
            );
          void save(() =>
            change((now) => ({
              ...now,
              service: {
                ...serviceOf(now as DiningSetupResponse),
                longAfterMinutes: long,
                tooLongAfterMinutes: tooLong,
              },
            })),
          );
        }}
      >
        <h3 className="text-[17px] font-bold">
          When a table has been here long
        </h3>
        {refused(problem)}
        {box("long", "Time turns yellow after")}
        {box("tooLong", "Time turns red after", error)}
        <Button
          type="submit"
          variant="dark"
          busy={busy}
          disabled={!typed}
          className="w-fit"
        >
          Save
        </Button>
      </form>
    </Card>
  );
}

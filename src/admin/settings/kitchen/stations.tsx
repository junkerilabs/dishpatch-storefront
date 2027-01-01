"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { GripVerticalIcon, MoreHorizontalIcon, PlusIcon } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import type {
  KitchenSetupRequest,
  StationRequest,
} from "@/api/generated/model";
import { Button, buttonClass } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input, inputClass } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { refused, useSave } from "../../menu/menu-dialogs";
import { itemCount, move } from "../../menu/menu-rules";
import { useReorder } from "../../menu/use-reorder";
import { useUnsavedChanges } from "../../use-unsaved-changes";
import { Comments } from "./comments";
import {
  assign,
  changeStation,
  kitchenProblem,
  type LateValues,
  type Left,
  lateMax,
  lateSchema,
  leftOver,
  type MenuPart,
  madeWords,
  StationGone,
  stationsMax,
} from "./kitchen-rules";
import { ItemsDialog, StationDialog } from "./station-dialogs";
import { useKitchen } from "./use-kitchen";

/** Makes a change to the newest setup and saves it. */
type Change = (
  edit: (setup: KitchenSetupRequest) => KitchenSetupRequest,
) => Promise<void>;

type Asking = { kind: "name" | "items" | "remove"; stationId?: string };

/**
 * A location's kitchen stations, from the board "Admin: stations": what each
 * makes, the dishes no station makes, and when a ticket is late.
 */
export function Stations({
  locationId,
  locationName,
}: {
  locationId: string;
  locationName: string;
}) {
  const { setup, menu, loading, error, reload, change } =
    useKitchen(locationId);
  const [asking, setAsking] = useState<Asking>();
  const close = () => setAsking(undefined);
  /** Takes the keyboard once a station, and its menu, is gone. */
  const heading = useRef<HTMLHeadingElement>(null);
  /** For a change made straight from the page, which has no dialog. */
  const direct = useSave(() => {}, kitchenProblem);

  if (error)
    return (
      <ProblemNotice
        title="The kitchen could not be loaded"
        error={error}
        onRetry={() => void reload()}
      />
    );
  if (loading || !setup)
    return (
      <p role="status" className="text-mut">
        Loading the kitchen…
      </p>
    );

  const { stations } = setup;
  const asked = stations.find(({ id }) => id === asking?.stationId);
  const save: Change = (edit) => direct.save(() => change(edit));

  return (
    <div className="grid max-w-[1040px] gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div className="min-w-0">
          <h2
            ref={heading}
            tabIndex={-1}
            className="font-heading text-xl leading-[1.08] font-extrabold tracking-[-0.025em] outline-none"
          >
            Stations
          </h2>
          <p className="text-mut mt-1">
            {locationName} · which kitchen screen makes what
          </p>
        </div>
        <Button
          variant="primary"
          disabled={stations.length >= stationsMax}
          onClick={() => setAsking({ kind: "name" })}
        >
          <PlusIcon aria-hidden="true" className="size-[18px]" />
          Add a station
        </Button>
      </div>
      {refused(
        asking?.kind === "items" && !asked
          ? kitchenProblem(new StationGone())
          : direct.problem,
      )}

      {stations.length === 0 ? (
        <Notice tone="info" title={`${locationName} has no stations yet`} quiet>
          <p>
            The kitchen works as one screen, and it shows every order whole. Add
            a station for each place that makes part of the menu, such as Grill
            or Drinks, and each can have a screen with only its own dishes.
          </p>
        </Notice>
      ) : (
        <>
          <StationList
            setup={setup}
            menu={menu}
            busy={direct.busy}
            save={save}
            onAsk={setAsking}
          />
          <LeftOver setup={setup} menu={menu} busy={direct.busy} save={save} />
        </>
      )}
      {/* A backend that doesn't say so always marks them ready. */}
      {setup.expoMarksReady === undefined ? null : (
        <MarksReady
          on={setup.expoMarksReady}
          busy={direct.busy}
          onChange={(expoMarksReady) =>
            save((now) => ({ ...now, expoMarksReady }))
          }
        />
      )}
      <LateTimes setup={setup} change={change} />
      <Comments setup={setup} change={change} />

      {asking?.kind === "name" ? (
        <StationDialog
          setup={setup}
          station={asked}
          change={change}
          onClose={close}
        />
      ) : null}
      {asking?.kind === "items" && asked ? (
        <ItemsDialog
          setup={setup}
          station={asked}
          menu={menu}
          change={change}
          onClose={close}
        />
      ) : null}
      {asking?.kind === "remove" && asked ? (
        <RemoveDialog
          station={asked}
          change={change}
          afterwards={heading}
          onClose={close}
        />
      ) : null}
    </div>
  );
}

function StationList({
  setup,
  menu,
  busy,
  save,
  onAsk,
}: {
  setup: KitchenSetupRequest;
  menu: readonly MenuPart[];
  busy: boolean;
  save: Change;
  onAsk: (asking: Asking) => void;
}) {
  const { stations } = setup;
  const inOrder = (ids: readonly (string | undefined)[]) =>
    save((now) => ({
      ...now,
      // One added by someone else meanwhile stays, after the rest.
      stations: [...now.stations].sort(
        (a, b) =>
          (ids.indexOf(a.id) + 1 || Number.POSITIVE_INFINITY) -
          (ids.indexOf(b.id) + 1 || Number.POSITIVE_INFINITY),
      ),
    }));
  const reorder = useReorder({
    items: stations,
    disabled: busy || stations.length < 2,
    onSave: inOrder,
  });
  const ids = reorder.order.map(({ id }) => id);

  return (
    <Card aria-labelledby="stations-title">
      <div className="px-5 pt-5 pb-2">
        <h3 id="stations-title" className="text-[17px] font-bold">
          Stations, in the order the kitchen works
        </h3>
        <p className="text-mut text-sm">
          A screen shows the stations it is paired to. Expo always shows every
          order whole.
        </p>
      </div>
      <p className="sr-only" role="status">
        {reorder.said}
      </p>
      <p id="station-move-help" className="sr-only">
        Drag to move, or press the up and down arrow keys. The new order is
        saved by itself.
      </p>
      <ul
        ref={(node) => {
          reorder.container.current = node;
        }}
        aria-label="Stations"
        className="m-0 list-none p-0"
      >
        {reorder.order.map((station, index) => {
          const { makes, about } = madeWords(setup, station, menu);
          return (
            <li
              key={station.id}
              data-reorder-row=""
              className={`border-line flex flex-wrap items-start gap-x-3 gap-y-2 border-t px-4 py-3.5 sm:px-5 ${reorder.dragging === station.id ? "bg-soft" : ""}`}
            >
              <button
                type="button"
                aria-label={`Move ${station.name}`}
                aria-describedby="station-move-help"
                className="text-mut inline-flex h-11 w-8 flex-none cursor-grab touch-none items-center justify-center border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-30 [&_svg]:size-5"
                {...reorder.handle(station)}
              >
                <GripVerticalIcon aria-hidden="true" />
              </button>
              <span
                aria-hidden="true"
                className="mt-3 size-5 flex-none rounded"
                style={{ background: station.color }}
              />
              <span className="min-w-0 flex-[1_1_200px] pt-0.5">
                <b className="block text-[17px] [overflow-wrap:anywhere]">
                  {station.name}
                </b>
                <span className="block text-sm">
                  {makes || "Nothing yet. Choose what it makes."}
                </span>
                {about ? (
                  <span className="text-mut block text-[13px]">{about}</span>
                ) : null}
                {station.earlyMinutes ? (
                  <span className="text-mut block text-[13px]">
                    Starts its slow dishes {station.earlyMinutes} min earlier
                  </span>
                ) : null}
              </span>
              <span className="flex flex-wrap gap-2">
                <Button
                  onClick={() =>
                    onAsk({ kind: "items", stationId: station.id })
                  }
                >
                  Choose items
                  <span className="sr-only"> for {station.name}</span>
                </Button>
                <Button
                  onClick={() => onAsk({ kind: "name", stationId: station.id })}
                >
                  <span>
                    Change
                    <span className="sr-only"> {station.name}</span>
                  </span>
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label={`More actions for ${station.name}`}
                    className={buttonClass(
                      "outline",
                      false,
                      "size-11 flex-none p-0",
                    )}
                  >
                    <MoreHorizontalIcon aria-hidden="true" className="size-5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-44">
                    {[
                      { label: "Move up", to: index - 1 },
                      { label: "Move down", to: index + 1 },
                    ].map(({ label, to }) => (
                      <DropdownMenuItem
                        key={label}
                        className="min-h-11 px-3"
                        disabled={busy || to < 0 || to >= ids.length}
                        onClick={() => void inOrder(move(ids, index, to))}
                      >
                        {label}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuItem
                      variant="destructive"
                      className="min-h-11 px-3"
                      onClick={() =>
                        onAsk({ kind: "remove", stationId: station.id })
                      }
                    >
                      Remove station
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The dishes no station makes, each with the station to give it to. */
function LeftOver({
  setup,
  menu,
  busy,
  save,
}: {
  setup: KitchenSetupRequest;
  menu: readonly MenuPart[];
  busy: boolean;
  save: Change;
}) {
  const { count, rows } = leftOver(setup, menu);
  const card = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const given = useRef<number>(undefined);
  // A row that got its station is gone, and the keyboard's place with it.
  useEffect(() => {
    if (busy || given.current === undefined) return;
    const next = card.current?.querySelectorAll<HTMLElement>(
      '[data-slot="select-trigger"]',
    );
    (next?.[Math.min(given.current, next.length - 1)] ?? heading.current)
      // The page stays where it is.
      ?.focus({ preventScroll: true });
    given.current = undefined;
  }, [busy]);

  function give({ part, dish }: Left, index: number, stationId: string) {
    given.current = index;
    void save((now) =>
      dish
        ? assign(now, "itemIds", dish.id, stationId)
        : assign(now, "categoryIds", part.id, stationId),
    );
  }

  return (
    <Card
      ref={card}
      aria-labelledby="left-title"
      className="grid gap-2.5 p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3
            ref={heading}
            tabIndex={-1}
            id="left-title"
            className="text-[17px] font-bold"
          >
            Items with no station
          </h3>
          <p className="text-mut text-sm">
            {count > 0
              ? "These show on Expo only, so no cook sees them."
              : "Every item on the menu has a station."}
          </p>
        </div>
        <Chip tone={count > 0 ? "warn" : "ok"}>{itemCount(count)}</Chip>
      </div>
      {rows.length > 0 ? (
        <ul aria-label="Items with no station" className="m-0 list-none p-0">
          {rows.map((row, index) => {
            const { part, dish } = row;
            const name = dish?.name ?? part.name;
            return (
              <li
                key={dish?.id ?? part.id}
                className="border-line flex flex-wrap items-center justify-between gap-3 border-t py-2.5 last:pb-0"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <b>{name}</b>{" "}
                  <span className="text-mut">
                    ·{" "}
                    {dish
                      ? part.name
                      : `the whole category, ${itemCount(part.dishes.length)}`}
                  </span>
                </span>
                <Select
                  value={null}
                  disabled={busy}
                  onValueChange={(id: string | null) => {
                    if (id) give(row, index, id);
                  }}
                  items={setup.stations.map((station) => ({
                    value: station.id,
                    label: station.name,
                  }))}
                >
                  <SelectTrigger
                    aria-label={`Station for ${name}`}
                    // Every size here: the storefront's own is half as tall.
                    className={`${inputClass} flex w-[200px] data-[size=default]:h-11`}
                  >
                    <SelectValue placeholder="Choose a station" />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {setup.stations.map((station) => (
                      <SelectItem
                        key={station.id}
                        value={station.id}
                        className="min-h-11 px-3"
                      >
                        {station.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Card>
  );
}

/** Whether the kitchen makes an order ready, or staff do. */
function MarksReady({
  on,
  busy,
  onChange,
}: {
  on: boolean;
  busy: boolean;
  onChange: (on: boolean) => Promise<void>;
}) {
  return (
    <Card
      aria-labelledby="ready-title"
      className="flex items-start justify-between gap-4 p-4 sm:p-5"
    >
      <div>
        <h3 id="ready-title" className="text-[17px] font-bold">
          Mark orders ready for pickup from the kitchen
        </h3>
        <p className="text-mut text-sm">
          {on
            ? "Finishing an order on the Expo screen marks it ready, and the guest sees it."
            : "The kitchen only clears the order from its screens. Staff mark it ready at the till or on the Orders page."}
        </p>
      </div>
      <Switch
        label="Mark orders ready for pickup from the kitchen"
        checked={on}
        disabled={busy}
        onClick={() => void onChange(!on)}
      />
    </Card>
  );
}

/** How long a ticket waits before it turns yellow, and then red. */
function LateTimes({
  setup,
  change,
}: {
  setup: KitchenSetupRequest;
  change: Change;
}) {
  const { lateYellowMinutes, lateRedMinutes } = setup;
  const form = useForm<LateValues>({
    resolver: zodResolver(lateSchema),
    // A newer copy fills the boxes, except one someone is typing in.
    values: { lateYellowMinutes, lateRedMinutes },
    resetOptions: { keepDirtyValues: true },
  });
  const { errors, isDirty } = form.formState;
  const [saved, setSaved] = useState(false);
  const { busy, problem, save } = useSave(() => setSaved(true), kitchenProblem);
  useUnsavedChanges(isDirty);

  const submit = form.handleSubmit((late) => {
    setSaved(false);
    return save(async () => {
      await change((now) => ({ ...now, ...late }));
      form.reset(late);
    });
  });
  const box = (name: keyof LateValues, label: string) => (
    <Field label={label} error={errors[name]?.message} className="w-[200px]">
      {(field) => (
        <span className="flex items-center gap-2">
          <Input
            {...field}
            type="number"
            inputMode="numeric"
            min={1}
            max={lateMax}
            {...form.register(name, {
              valueAsNumber: true,
              onChange: () => setSaved(false),
            })}
          />
          <span aria-hidden="true" className="text-[13px] font-bold">
            minutes
          </span>
        </span>
      )}
    </Field>
  );

  return (
    <Card aria-labelledby="late-title" className="p-4 sm:p-5">
      <form onSubmit={submit} noValidate className="grid gap-3">
        <h3 id="late-title" className="text-[17px] font-bold">
          When a ticket counts as late
        </h3>
        {refused(problem)}
        <div className="flex flex-wrap items-start gap-4">
          {box("lateYellowMinutes", "Turns yellow after")}
          {box("lateRedMinutes", "Turns red after")}
          <Button
            type="submit"
            variant="dark"
            busy={busy}
            className="max-sm:w-full sm:mt-[26px]"
          >
            {busy ? "Saving…" : "Save"}
            <span className="sr-only"> the late times</span>
          </Button>
        </div>
        {saved && !isDirty ? (
          <Notice tone="ok" className="py-2">
            <p>Saved. The kitchen’s screens follow it from now on.</p>
          </Notice>
        ) : null}
      </form>
    </Card>
  );
}

function RemoveDialog({
  station,
  change,
  afterwards,
  onClose,
}: {
  station: StationRequest;
  change: Change;
  /** Where the keyboard goes once the station is gone. */
  afterwards: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { busy, problem, save } = useSave(onClose, kitchenProblem);
  const sent = useRef(false);
  return (
    <ConfirmDialog
      open
      title={`Remove ${station.name}?`}
      action="Remove station"
      busyAction="Removing…"
      busy={busy}
      fields={refused(problem)}
      finalFocus={() => (sent.current ? afterwards.current : true)}
      onClose={() => {
        sent.current = false;
        onClose();
      }}
      onConfirm={() => {
        sent.current = true;
        void save(() =>
          change((now) => ({
            ...changeStation(now, station.id, (same) => same),
            stations: now.stations.filter(({ id }) => id !== station.id),
          })),
        );
      }}
    >
      <p>
        The dishes picked for it one by one go back to their category’s station.
        Anything left without a station shows on Expo only.
      </p>
      <p>Orders already in the kitchen stay as they are.</p>
    </ConfirmDialog>
  );
}

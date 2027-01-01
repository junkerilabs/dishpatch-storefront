"use client";

import { useState } from "react";
import type {
  KitchenSetupRequest,
  StationRequest,
} from "@/api/generated/model";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Check, Field, Input } from "@/components/admin/field";
import { refused, useSave } from "../../menu/menu-dialogs";
import { itemCount } from "../../menu/menu-rules";
import {
  type Choice,
  categoryMaker,
  changeStation,
  type Dish,
  earlyMax,
  freeColor,
  isMade,
  kitchenProblem,
  type MenuPart,
  makerOf,
  nameProblem,
  nextChoices,
  stationNameMax,
  typedEarly,
  withChoices,
} from "./kitchen-rules";

type Change = (
  edit: (setup: KitchenSetupRequest) => KitchenSetupRequest,
) => Promise<void>;

/** Adds a station, or changes one's name, color and when it starts. */
export function StationDialog({
  setup,
  station,
  change,
  onClose,
}: {
  setup: KitchenSetupRequest;
  /** The station to change, or none to add one. */
  station: StationRequest | undefined;
  change: Change;
  onClose: () => void;
}) {
  // What the dialog was opened for, also if someone removes it meanwhile.
  const [opened] = useState(station);
  const [name, setName] = useState(opened?.name ?? "");
  const [color, setColor] = useState(() => opened?.color ?? freeColor(setup));
  const [early, setEarly] = useState(() => String(opened?.earlyMinutes || ""));
  const [nameError, setNameError] = useState<string>();
  const [earlyError, setEarlyError] = useState<string>();
  const { busy, problem, save } = useSave(onClose, kitchenProblem);
  return (
    <ConfirmDialog
      open
      title={opened ? `Change ${opened.name}` : "Add a station"}
      action={opened ? "Save station" : "Add station"}
      busyAction="Saving…"
      variant="dark"
      busy={busy}
      onClose={onClose}
      onConfirm={() => {
        const wrong = nameProblem(setup, opened?.id, name);
        setNameError(wrong);
        const earlyMinutes = typedEarly(early);
        setEarlyError(
          earlyMinutes === undefined
            ? `Enter whole minutes, from 0 to ${earlyMax}.`
            : undefined,
        );
        if (wrong || earlyMinutes === undefined) return;
        const look = { name: name.trim(), color, earlyMinutes };
        void save(() =>
          change((now) =>
            opened
              ? changeStation(now, opened.id, (same) => ({ ...same, ...look }))
              : {
                  ...now,
                  stations: [
                    ...now.stations,
                    { ...look, categoryIds: [], itemIds: [] },
                  ],
                },
          ),
        );
      }}
      fields={
        <>
          {refused(problem)}
          <Field label="Name" error={nameError}>
            {(props) => (
              <Input
                {...props}
                value={name}
                maxLength={stationNameMax}
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Field label="Color">
            {(props) => (
              <input
                {...props}
                type="color"
                value={color}
                onChange={(event) => setColor(event.target.value.toLowerCase())}
                className="border-line h-11 w-20 cursor-pointer rounded-md border bg-transparent p-1"
              />
            )}
          </Field>
          <Field
            label="Starts earlier, in minutes"
            hint="For slow dishes, such as a tandoor’s. An order for later shows here this much sooner when it has a dish that takes longer. Leave it empty to start with the rest."
            error={earlyError}
          >
            {(props) => (
              <Input
                {...props}
                value={early}
                inputMode="numeric"
                maxLength={3}
                autoComplete="off"
                className="w-24"
                onChange={(event) => setEarly(event.target.value)}
              />
            )}
          </Field>
        </>
      }
    >
      <p>
        {opened
          ? "Orders already in the kitchen keep the name they came with."
          : "A place in the kitchen that makes part of the menu, such as Grill. Choose what it makes next."}
      </p>
    </ConfirmDialog>
  );
}

/** What one station makes: whole categories, and single dishes of others. */
export function ItemsDialog({
  setup,
  station,
  menu,
  change,
  onClose,
}: {
  setup: KitchenSetupRequest;
  station: StationRequest;
  menu: readonly MenuPart[];
  change: Change;
  onClose: () => void;
}) {
  // Only what was ticked and cleared is kept, so a newer setup read
  // meanwhile shows through and is never overwritten with an older one.
  const [choices, setChoices] = useState<Choice[]>([]);
  const { busy, problem, save } = useSave(onClose, kitchenProblem);
  const made = withChoices(setup, station.id, choices);
  const box = (part: MenuPart, dish?: Dish) => ({
    checked: isMade(made, station.id, { part, dish }),
    onChange: (event: { target: { checked: boolean } }) =>
      setChoices(
        nextChoices(setup, station.id, choices, {
          part,
          dish,
          on: event.target.checked,
        }),
      ),
  });
  /** The other station that makes it now, which a tick takes it from. */
  const elsewhere = (maker: StationRequest | undefined) =>
    maker && maker.id !== station.id ? (
      <span className="text-mut font-normal"> · now at {maker.name}</span>
    ) : null;

  return (
    <ConfirmDialog
      open
      title={`What ${station.name} makes`}
      action="Save items"
      busyAction="Saving…"
      variant="dark"
      busy={busy}
      onClose={onClose}
      onConfirm={() =>
        void save(() => change((now) => withChoices(now, station.id, choices)))
      }
      fields={
        <>
          {refused(problem)}
          {menu.length === 0 ? <p>The menu has no categories yet.</p> : null}
          {/* It scrolls by itself, so the buttons stay in view. */}
          <div className="relative max-h-[55dvh] overflow-y-auto">
            {menu.map((part) => {
              const maker = categoryMaker(made, part.id);
              const here = maker?.id === station.id;
              return (
                <fieldset
                  key={part.id}
                  className="border-line m-0 min-w-0 border-0 border-t p-0 py-1"
                >
                  <legend className="sr-only">{part.name}</legend>
                  <Check
                    className="font-bold"
                    label={
                      <span>
                        All of {part.name}
                        <span className="text-mut font-normal">
                          {" "}
                          · {itemCount(part.dishes.length)}
                        </span>
                        {elsewhere(maker)}
                      </span>
                    }
                    {...box(part)}
                  />
                  {part.dishes.length > 0 ? (
                    <details
                      open={part.dishes.some((dish) =>
                        setup.stations.some(({ itemIds }) =>
                          itemIds.includes(dish.id),
                        ),
                      )}
                      className="pl-7"
                    >
                      <summary className="text-ink2 flex min-h-11 cursor-pointer items-center text-sm font-semibold underline underline-offset-[3px]">
                        Pick single items
                        <span className="sr-only"> of {part.name}</span>
                      </summary>
                      <ul className="m-0 list-none p-0">
                        {part.dishes.map((dish) => {
                          const by = makerOf(made, dish);
                          return (
                            <li key={dish.id}>
                              <Check
                                label={
                                  <span>
                                    {dish.name}
                                    {by?.id === maker?.id
                                      ? null
                                      : elsewhere(by)}
                                  </span>
                                }
                                // Made here with its category. To make it
                                // somewhere else, tick it at that station.
                                disabled={here && by?.id === station.id}
                                {...box(part, dish)}
                              />
                            </li>
                          );
                        })}
                      </ul>
                    </details>
                  ) : null}
                </fieldset>
              );
            })}
          </div>
        </>
      }
    >
      <p>
        A dish follows its category, unless you pick it for a station by itself.
        Ticking something another station makes moves it here.
      </p>
    </ConfirmDialog>
  );
}

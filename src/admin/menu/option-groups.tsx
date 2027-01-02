"use client";

import { useQueries, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  addModifierChoice,
  archiveModifierChoice,
  archiveModifierGroup,
  clearModifierChoiceLocation,
  createModifierGroup,
  getListModifierChoiceLocationsQueryOptions,
  restoreModifierGroup,
  setModifierChoiceLocation,
  updateModifierChoice,
  updateModifierGroup,
  useListModifierGroups,
} from "@/api/generated/endpoints/modifier-group-controller/modifier-group-controller";
import type { ChoiceResponse, GroupResponse } from "@/api/generated/model";
import { Button, LinkButton } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { Pick } from "@/components/admin/pick";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import { Chilis } from "./chilis";
import {
  deltaWords,
  groupProblem,
  maxChoicesInGroup,
  needWords,
  rulesProblem,
  ruleWords,
  typedCount,
  typedDelta,
} from "./group-rules";
import { active, archived, type Part, versionTag } from "./menu-rules";

type Asking =
  | { kind: "group"; group?: GroupResponse }
  | { kind: "choice"; group: GroupResponse; choice?: ChoiceResponse }
  | { kind: "archive-group"; group: GroupResponse }
  | { kind: "archive-choice"; group: GroupResponse; choice: ChoiceResponse };

/**
 * The option groups of one part of the menu: each group's rules and its
 * choices with their extra prices. A group is written once and offered by
 * as many items as tick it in the item editor.
 */
export function OptionGroups({
  part,
  view,
  locationId,
  locationName,
  mayChange,
  currency,
}: {
  part: Part;
  /** The live groups, or the archived ones. */
  view: "groups" | "archived";
  locationId: string | undefined;
  locationName: string | undefined;
  /** Whether this person changes this part of the menu. */
  mayChange: boolean;
  currency: string | undefined;
}) {
  const queries = useQueryClient();
  const menuOf = part === "own" ? locationId : undefined;
  const list = useListModifierGroups(
    part === "own" ? { locationId } : undefined,
    { query: { enabled: part === "shared" || Boolean(locationId) } },
  );
  const groups = list.data?.data ?? [];
  const live = active(groups);
  // A shared group's choices can be sold out at one location.
  const places = useQueries({
    queries: (part === "shared" && locationId && view === "groups"
      ? live
      : []
    ).map((group) =>
      getListModifierChoiceLocationsQueryOptions(group.id ?? ""),
    ),
  });
  const soldOutHere = new Set(
    places
      .flatMap((query) => query.data?.data ?? [])
      .filter((one) => one.locationId === locationId && one.available === false)
      .map((one) => one.choiceId),
  );

  const [asking, setAsking] = useState<Asking>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  const refresh = () =>
    queries.invalidateQueries({
      predicate: ({ queryKey }) =>
        typeof queryKey[0] === "string" && queryKey[0].includes("/menu"),
    });
  /** The newest copy read, so a second try after a refusal can work. */
  const fresh = (group: GroupResponse) =>
    groups.find(({ id }) => id === group.id) ?? group;
  async function change(action: () => Promise<unknown>) {
    setProblem(undefined);
    try {
      await action();
    } finally {
      await refresh();
    }
  }
  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await change(action);
    } catch (error) {
      setProblem(groupProblem(error));
    } finally {
      setBusy(false);
    }
  }

  const everywhere =
    part === "shared"
      ? "This group is shared: the change applies to every item that offers it, at every location."
      : `The change applies to every item at ${locationName ?? "this location"} that offers this group.`;

  if (list.error)
    return (
      <ProblemNotice
        error={list.error}
        title="The option groups could not be loaded"
        onRetry={() => void refresh()}
      />
    );

  if (view === "archived")
    return (
      <Card aria-label="Archived option groups">
        <div className="px-4 pt-3.5 pb-2.5">
          <h2 className="text-[17px] font-bold">Archived option groups</h2>
          <p className="text-mut text-sm">
            No item offers these. Bringing one back does not put it back on the
            items that offered it.
          </p>
        </div>
        {problem ? (
          <Notice title="Not saved" className="mx-4 mb-3">
            <p>{problem}</p>
          </Notice>
        ) : null}
        {archived(groups).length === 0 ? (
          <p className="text-mut border-line border-t px-4 py-4 text-sm">
            {list.isPending ? "Loading…" : "No archived option groups."}
          </p>
        ) : (
          <ul className="m-0 list-none p-0">
            {archived(groups).map((group) => (
              <li
                key={group.id}
                className="border-line flex flex-wrap items-center justify-between gap-x-3 border-t px-4 py-1.5"
              >
                <span className="min-w-0">
                  <b>{group.name}</b>{" "}
                  <span className="text-mut text-[13px]">
                    {needWords(group)} · {ruleWords(group)}
                  </span>
                </span>
                {mayChange ? (
                  <Button
                    small
                    disabled={busy}
                    onClick={() =>
                      void act(() =>
                        restoreModifierGroup(
                          group.id ?? "",
                          ifMatch(versionTag(group)),
                        ),
                      )
                    }
                  >
                    Bring back<span className="sr-only"> {group.name}</span>
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    );

  return (
    <div className="grid gap-[clamp(10px,1.4vw,16px)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-mut text-sm">
          A group is written once. Tick it on each item that offers it, in the
          item’s own page.
        </p>
        {mayChange ? (
          <Button onClick={() => setAsking({ kind: "group" })}>
            <PlusIcon aria-hidden="true" className="size-[18px]" />
            New option group
          </Button>
        ) : null}
      </div>
      {problem ? (
        <Notice title="Not saved">
          <p>{problem}</p>
        </Notice>
      ) : null}
      {list.isPending ? (
        <p className="text-mut text-sm">Loading…</p>
      ) : live.length === 0 ? (
        <Card className="p-4">
          <p className="text-mut text-sm">
            No option groups on this part of the menu yet.
          </p>
        </Card>
      ) : (
        live.map((group) => {
          const choices = active(group.choices ?? []);
          return (
            <Card key={group.id} aria-label={group.name} className="pb-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3 pb-2">
                <h2 className="mr-auto text-[17px] font-bold">{group.name}</h2>
                <Chip tone={(group.minChoices ?? 0) > 0 ? "ink" : "plain"}>
                  {needWords(group)}
                </Chip>
                <Chip>{ruleWords(group)}</Chip>
                {mayChange ? (
                  <>
                    <LinkButton
                      onClick={() => setAsking({ kind: "group", group })}
                    >
                      Edit rules
                      <span className="sr-only"> of {group.name}</span>
                    </LinkButton>
                    <LinkButton
                      onClick={() =>
                        setAsking({ kind: "archive-group", group })
                      }
                    >
                      Archive<span className="sr-only"> {group.name}</span>
                    </LinkButton>
                  </>
                ) : null}
              </div>
              {choices.length === 0 ? (
                <p className="text-mut border-line border-t px-4 py-3 text-sm">
                  No choices yet.
                </p>
              ) : (
                <ul className="m-0 list-none p-0">
                  {choices.map((choice) => {
                    const off = soldOutHere.has(choice.id);
                    return (
                      <li
                        key={choice.id}
                        data-choice={choice.name}
                        className="border-line flex flex-wrap items-center gap-x-3 border-t px-4 py-1"
                      >
                        <span className="min-w-0 flex-[1_1_160px]">
                          <b>{choice.name}</b>{" "}
                          <span className="text-mut text-[13px]">
                            {deltaWords(choice.priceDelta, currency)}
                          </span>
                          {choice.spiceLevel ? (
                            <>
                              {" "}
                              <Chilis level={choice.spiceLevel} />
                            </>
                          ) : null}
                          {choice.available === false ? (
                            <Chip tone="bad" className="ml-2">
                              Sold out
                            </Chip>
                          ) : off ? (
                            <Chip tone="bad" className="ml-2">
                              Sold out at {locationName}
                            </Chip>
                          ) : null}
                        </span>
                        {part === "shared" &&
                        locationId &&
                        choice.available !== false ? (
                          <LinkButton
                            disabled={busy}
                            onClick={() =>
                              void act(() =>
                                off
                                  ? clearModifierChoiceLocation(
                                      group.id ?? "",
                                      choice.id ?? "",
                                      locationId,
                                    )
                                  : setModifierChoiceLocation(
                                      group.id ?? "",
                                      choice.id ?? "",
                                      locationId,
                                      { available: false },
                                    ),
                              )
                            }
                          >
                            {off
                              ? `Back on sale at ${locationName}`
                              : `Sold out at ${locationName}`}
                            <span className="sr-only"> for {choice.name}</span>
                          </LinkButton>
                        ) : null}
                        {mayChange ? (
                          <>
                            <Switch
                              label={`${choice.name} on sale${part === "shared" ? " everywhere" : ""}`}
                              checked={choice.available !== false}
                              disabled={busy}
                              onClick={() =>
                                void act(() =>
                                  updateModifierChoice(
                                    group.id ?? "",
                                    choice.id ?? "",
                                    { available: choice.available === false },
                                    ifMatch(versionTag(fresh(group))),
                                  ),
                                )
                              }
                            />
                            <LinkButton
                              onClick={() =>
                                setAsking({ kind: "choice", group, choice })
                              }
                            >
                              Edit
                              <span className="sr-only"> {choice.name}</span>
                            </LinkButton>
                            <LinkButton
                              onClick={() =>
                                setAsking({
                                  kind: "archive-choice",
                                  group,
                                  choice,
                                })
                              }
                            >
                              Remove
                              <span className="sr-only"> {choice.name}</span>
                            </LinkButton>
                          </>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
              {mayChange ? (
                <div className="border-line border-t px-2 pt-1">
                  <Button
                    variant="ghost"
                    disabled={choices.length >= maxChoicesInGroup}
                    onClick={() => setAsking({ kind: "choice", group })}
                  >
                    <PlusIcon aria-hidden="true" className="size-[18px]" />
                    Add a choice
                    <span className="sr-only"> to {group.name}</span>
                  </Button>
                </div>
              ) : null}
            </Card>
          );
        })
      )}

      {asking?.kind === "group" ? (
        <GroupDialog
          key={asking.group?.id ?? "new"}
          group={asking.group}
          note={
            asking.group
              ? everywhere
              : `The group is for ${part === "shared" ? "every location" : `${locationName ?? "this location"} only`}.`
          }
          onClose={() => setAsking(undefined)}
          onSave={(values) =>
            change(() =>
              asking.group
                ? updateModifierGroup(
                    asking.group.id ?? "",
                    {
                      name: values.name,
                      minChoices: values.minChoices,
                      ...(values.repeatable !==
                      (asking.group.repeatable === true)
                        ? { repeatable: values.repeatable }
                        : {}),
                      ...(values.maxChoices !== undefined
                        ? { maxChoices: values.maxChoices }
                        : asking.group.maxChoices == null
                          ? {}
                          : // Taking the limit off is a null in the merge
                            // patch, which the generated type leaves out.
                            { maxChoices: null as unknown as undefined }),
                    },
                    ifMatch(versionTag(fresh(asking.group))),
                  )
                : createModifierGroup({
                    locationId: menuOf,
                    name: values.name,
                    minChoices: values.minChoices,
                    maxChoices: values.maxChoices,
                    ...(values.repeatable ? { repeatable: true } : {}),
                    choices: values.choices,
                  }),
            )
          }
        />
      ) : null}
      {asking?.kind === "choice" ? (
        <ChoiceDialog
          key={asking.choice?.id ?? "new"}
          groupName={asking.group.name ?? ""}
          // An older backend has none to set.
          hasChilis={(asking.group.choices ?? []).some(
            ({ spiceLevel }) => spiceLevel !== undefined,
          )}
          choice={asking.choice}
          note={everywhere}
          onClose={() => setAsking(undefined)}
          onSave={(values) =>
            change(() =>
              asking.choice
                ? updateModifierChoice(
                    asking.group.id ?? "",
                    asking.choice.id ?? "",
                    values,
                    ifMatch(versionTag(fresh(asking.group))),
                  )
                : addModifierChoice(
                    asking.group.id ?? "",
                    values,
                    ifMatch(versionTag(fresh(asking.group))),
                  ),
            )
          }
        />
      ) : null}
      {asking?.kind === "archive-group" || asking?.kind === "archive-choice" ? (
        <RemoveDialog
          title={
            asking.kind === "archive-group"
              ? `Archive ${asking.group.name}?`
              : `Remove ${asking.choice.name}?`
          }
          action={
            asking.kind === "archive-group" ? "Archive group" : "Remove choice"
          }
          onClose={() => setAsking(undefined)}
          onConfirm={() =>
            change(() =>
              asking.kind === "archive-group"
                ? archiveModifierGroup(
                    asking.group.id ?? "",
                    ifMatch(versionTag(fresh(asking.group))),
                  )
                : archiveModifierChoice(
                    asking.group.id ?? "",
                    asking.choice.id ?? "",
                    ifMatch(versionTag(fresh(asking.group))),
                  ),
            )
          }
        >
          {asking.kind === "archive-group" ? (
            <>
              Every item that offers <b>{asking.group.name}</b> stops offering
              it straight away. You can bring the group back from Archived, and
              then tick it on the items again.
            </>
          ) : (
            <>
              Guests can no longer pick <b>{asking.choice.name}</b> in{" "}
              <b>{asking.group.name}</b>. Past orders keep it. To offer it
              again, add it as a new choice.
            </>
          )}{" "}
          {everywhere}
        </RemoveDialog>
      ) : null}
    </div>
  );
}

function useSave(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  return {
    busy,
    problem,
    setProblem,
    async save(action: () => Promise<unknown>) {
      setBusy(true);
      setProblem(undefined);
      try {
        await action();
        onDone();
      } catch (error) {
        setProblem(groupProblem(error));
      } finally {
        setBusy(false);
      }
    },
  };
}
const refused = (problem: string | undefined) =>
  problem ? (
    <Notice title="Not saved">
      <p>{problem}</p>
    </Notice>
  ) : null;

type GroupValues = {
  name: string;
  minChoices: number;
  maxChoices: number | undefined;
  repeatable: boolean;
  choices: { name: string; priceDelta: string }[];
};

/** A group's name and rules; a new group's first choices too. */
function GroupDialog({
  group,
  note,
  onSave,
  onClose,
}: {
  group?: GroupResponse;
  note: string;
  onSave: (values: GroupValues) => Promise<unknown>;
  onClose: () => void;
}) {
  const [name, setName] = useState(group?.name ?? "");
  const [min, setMin] = useState(`${group?.minChoices ?? 0}`);
  const [max, setMax] = useState(
    group?.maxChoices === undefined || group.maxChoices === null
      ? group
        ? ""
        : "1"
      : `${group.maxChoices}`,
  );
  const [repeatable, setRepeatable] = useState(group?.repeatable === true);
  const [rows, setRows] = useState([
    { name: "", price: "" },
    { name: "", price: "" },
  ]);
  const [nameError, setNameError] = useState<string>();
  const { busy, problem, setProblem, save } = useSave(onClose);
  const setRow = (index: number, change: { name?: string; price?: string }) =>
    setRows(
      rows.map((row, at) => (at === index ? { ...row, ...change } : row)),
    );

  function confirm() {
    setNameError(name.trim() ? undefined : "Give the group a name.");
    const fewest = typedCount(min || "0");
    const most = max.trim() === "" ? undefined : typedCount(max);
    if (fewest === undefined || (max.trim() !== "" && most === undefined))
      return setProblem("Enter whole numbers for the fewest and the most.");
    const filled = rows.filter((row) => row.name.trim());
    const choices = filled.map((row) => ({
      name: row.name.trim(),
      priceDelta: typedDelta(row.price),
    }));
    if (choices.some((choice) => choice.priceDelta === undefined))
      return setProblem("Enter each extra price as an amount, such as 1.50.");
    const offered = group ? active(group.choices ?? []).length : choices.length;
    const unmet = rulesProblem(fewest, most, offered, repeatable);
    if (unmet) return setProblem(unmet);
    if (!name.trim()) return;
    void save(() =>
      onSave({
        name: name.trim(),
        minChoices: fewest,
        maxChoices: most,
        repeatable,
        choices: choices as GroupValues["choices"],
      }),
    );
  }

  return (
    <ConfirmDialog
      open
      title={group ? `Edit ${group.name}` : "New option group"}
      action={group ? "Save group" : "Add group"}
      busyAction="Saving…"
      variant="dark"
      busy={busy}
      onClose={onClose}
      onConfirm={confirm}
      fields={
        <>
          {refused(problem)}
          <Field
            label="Name"
            hint="Guests read it as the question, such as “Choose your spice”."
            error={nameError}
          >
            {(props) => (
              <Input
                {...props}
                value={name}
                maxLength={100}
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fewest to choose" hint="0 makes it optional.">
              {(props) => (
                <Input
                  {...props}
                  inputMode="numeric"
                  value={min}
                  onChange={(event) => setMin(event.target.value)}
                />
              )}
            </Field>
            <Field label="Most to choose" hint="Empty for no limit.">
              {(props) => (
                <Input
                  {...props}
                  inputMode="numeric"
                  value={max}
                  onChange={(event) => setMax(event.target.value)}
                />
              )}
            </Field>
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="m-0 text-sm">
              <b>The same choice more than once</b>
              <br />
              <span className="text-mut">
                Staff can add double cheese at the till. Each time counts and
                adds its price.
              </span>
            </p>
            <Switch
              label="The same choice more than once"
              checked={repeatable}
              onClick={() => setRepeatable(!repeatable)}
            />
          </div>
          {group ? null : (
            <fieldset className="m-0 grid gap-2 border-0 p-0">
              <legend className="mb-1.5 p-0 text-[13px] font-bold">
                Choices
              </legend>
              {rows.map((row, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the rows are only added at the end
                <div key={index} className="grid grid-cols-[1fr_7rem] gap-2">
                  <Input
                    aria-label={`Choice ${index + 1}`}
                    placeholder="Name"
                    value={row.name}
                    maxLength={100}
                    autoComplete="off"
                    onChange={(event) =>
                      setRow(index, { name: event.target.value })
                    }
                  />
                  <Input
                    aria-label={`Extra price for choice ${index + 1}`}
                    placeholder="Extra price"
                    inputMode="decimal"
                    value={row.price}
                    autoComplete="off"
                    onChange={(event) =>
                      setRow(index, { price: event.target.value })
                    }
                  />
                </div>
              ))}
              <LinkButton
                className="justify-self-start"
                onClick={() => setRows([...rows, { name: "", price: "" }])}
              >
                Add another choice
              </LinkButton>
            </fieldset>
          )}
        </>
      }
    >
      <p>{note} Guests see it straight away.</p>
    </ConfirmDialog>
  );
}

type ChoiceValues = { name: string; priceDelta: string; spiceLevel?: number };

/** A choice's name, what it adds to the price and its chilis. */
function ChoiceDialog({
  groupName,
  hasChilis,
  choice,
  note,
  onSave,
  onClose,
}: {
  groupName: string;
  hasChilis: boolean;
  choice?: ChoiceResponse;
  note: string;
  onSave: (values: ChoiceValues) => Promise<unknown>;
  onClose: () => void;
}) {
  const [name, setName] = useState(choice?.name ?? "");
  const [price, setPrice] = useState(choice?.priceDelta ?? "");
  // Until one is picked, a new choice starts as its name says.
  const [spiceLevel, setSpiceLevel] = useState(choice?.spiceLevel);
  const [errors, setErrors] = useState<{ name?: string; price?: string }>({});
  const { busy, problem, save } = useSave(onClose);
  return (
    <ConfirmDialog
      open
      title={choice ? `Edit ${choice.name}` : `Add a choice to ${groupName}`}
      action={choice ? "Save choice" : "Add choice"}
      busyAction="Saving…"
      variant="dark"
      busy={busy}
      onClose={onClose}
      onConfirm={() => {
        const priceDelta = typedDelta(price);
        const found = {
          name: name.trim() ? undefined : "Give the choice a name.",
          price: priceDelta
            ? undefined
            : "Enter an amount, such as 1.50, or leave it empty.",
        };
        setErrors(found);
        if (found.name || !priceDelta) return;
        void save(() =>
          onSave({
            name: name.trim(),
            priceDelta,
            ...(spiceLevel === choice?.spiceLevel ? {} : { spiceLevel }),
          }),
        );
      }}
      fields={
        <>
          {refused(problem)}
          <Field label="Name" error={errors.name}>
            {(props) => (
              <Input
                {...props}
                value={name}
                maxLength={100}
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Field
            label="Extra price"
            hint="What it adds to the item’s price. Empty means no extra."
            error={errors.price}
          >
            {(props) => (
              <Input
                {...props}
                type="text"
                inputMode="decimal"
                value={price}
                autoComplete="off"
                onChange={(event) => setPrice(event.target.value)}
              />
            )}
          </Field>
          {hasChilis ? (
            <Pick
              label="Chilis on KDS"
              options={["0", "1", "2", "3"].map((value) => ({
                value,
                label:
                  value === "0" ? "None" : <Chilis level={Number(value)} />,
              }))}
              value={spiceLevel === undefined ? undefined : `${spiceLevel}`}
              onChange={(value) => setSpiceLevel(Number(value))}
            />
          ) : null}
        </>
      }
    >
      <p>{note}</p>
    </ConfirmDialog>
  );
}

function RemoveDialog({
  title,
  action,
  children,
  onConfirm,
  onClose,
}: {
  title: string;
  action: string;
  children: React.ReactNode;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  const { busy, problem, save } = useSave(onClose);
  return (
    <ConfirmDialog
      open
      title={title}
      action={action}
      busyAction="Saving…"
      busy={busy}
      onClose={onClose}
      onConfirm={() => void save(onConfirm)}
      fields={refused(problem) ?? undefined}
    >
      <p>{children}</p>
    </ConfirmDialog>
  );
}

"use client";

import { useState } from "react";
import type { CategoryResponse } from "@/api/generated/model";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input, Textarea } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { MarkFields, TicketLine } from "../kitchen-marks/mark-fields";
import { type Mark, markOf } from "../kitchen-marks/marks";
import { menuProblem } from "./menu-rules";

/** Runs a save, keeps the dialog open on a refusal and says why. */
export function useSave(
  onDone: () => void,
  /** The screen's own words for a refusal. */
  words: (error: unknown) => string = menuProblem,
) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  return {
    busy,
    problem,
    async save(action: () => Promise<unknown>) {
      setBusy(true);
      setProblem(undefined);
      try {
        await action();
        onDone();
      } catch (error) {
        setProblem(words(error));
      } finally {
        setBusy(false);
      }
    },
  };
}

export const refused = (problem: string | undefined) =>
  problem ? (
    <Notice title="Not saved">
      <p>{problem}</p>
    </Notice>
  ) : null;

/** Adds a category, or changes its words and its look on kitchen tickets. */
export function CategoryDialog({
  category,
  reach,
  onSave,
  onClose,
}: {
  /** The category to change, or none to add one. */
  category?: CategoryResponse;
  /** "every location" or "Downtown only" */
  reach: string;
  onSave: (
    values: { name: string; description: string } & Mark,
  ) => Promise<unknown>;
  onClose: () => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [description, setDescription] = useState(category?.description ?? "");
  const [mark, setMark] = useState(() => markOf(category));
  const [nameError, setNameError] = useState<string>();
  const { busy, problem, save } = useSave(onClose);
  return (
    <ConfirmDialog
      open
      title={category ? `Edit ${category.name}` : "Add a category"}
      action={category ? "Save category" : "Add category"}
      busyAction="Saving…"
      variant="dark"
      busy={busy}
      onClose={onClose}
      onConfirm={() => {
        if (!name.trim()) return setNameError("Give the category a name.");
        setNameError(undefined);
        void save(() =>
          onSave({
            name: name.trim(),
            description: description.trim(),
            ...mark,
          }),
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
                maxLength={100}
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Field
            label="Description"
            hint="Optional. Guests read it under the name."
          >
            {(props) => (
              <Textarea
                {...props}
                value={description}
                maxLength={500}
                onChange={(event) => setDescription(event.target.value)}
              />
            )}
          </Field>
          <section
            aria-label="On kitchen tickets"
            className="border-line grid gap-3 border-t pt-3"
          >
            <div>
              <h3 className="text-[15px] font-bold">On kitchen tickets</h3>
              <p className="text-mut text-[13px]">
                Every dish of this category follows this, unless the dish says
                otherwise. Guests never see it.
              </p>
            </div>
            <TicketLine
              name={name.trim() || "A dish"}
              comment="Its comments"
              mark={mark}
            />
            <MarkFields
              mark={mark}
              none="None"
              onChange={(change) => setMark({ ...mark, ...change })}
            />
          </section>
        </>
      }
    >
      <p>
        {category ? "This changes" : "This adds"} the category for{" "}
        <b>{reach}</b>, and guests see it straight away.
      </p>
    </ConfirmDialog>
  );
}

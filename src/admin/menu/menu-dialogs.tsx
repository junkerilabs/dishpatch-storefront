"use client";

import { useState } from "react";
import type { CategoryResponse, ItemResponse } from "@/api/generated/model";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input, Textarea } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { menuProblem, typedPrice } from "./menu-rules";

/** Runs a save, keeps the dialog open on a refusal and says why. */
function useSave(onDone: () => void) {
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
        setProblem(menuProblem(error));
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

/** Adds a category, or changes one's name and description. */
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
  onSave: (values: { name: string; description: string }) => Promise<unknown>;
  onClose: () => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [description, setDescription] = useState(category?.description ?? "");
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
          onSave({ name: name.trim(), description: description.trim() }),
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

/** Adds an item to a category, or changes one's name, price and description. */
export function ItemDialog({
  item,
  categoryName,
  reach,
  onSave,
  onClose,
}: {
  /** The item to change, or none to add one. */
  item?: ItemResponse;
  categoryName: string;
  reach: string;
  onSave: (values: {
    name: string;
    price: string;
    description: string;
  }) => Promise<unknown>;
  onClose: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [price, setPrice] = useState(item?.price ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [errors, setErrors] = useState<{ name?: string; price?: string }>({});
  const { busy, problem, save } = useSave(onClose);
  return (
    <ConfirmDialog
      open
      title={item ? `Edit ${item.name}` : `Add an item to ${categoryName}`}
      action={item ? "Save item" : "Add item"}
      busyAction="Saving…"
      variant="dark"
      busy={busy}
      onClose={onClose}
      onConfirm={() => {
        const amount = typedPrice(price);
        const found = {
          name: name.trim() ? undefined : "Give the item a name.",
          price: amount ? undefined : "Enter a price, such as 12.50.",
        };
        setErrors(found);
        if (found.name || !amount) return;
        void save(() =>
          onSave({
            name: name.trim(),
            price: amount,
            description: description.trim(),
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
                maxLength={150}
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Field label="Price" error={errors.price}>
            {(props) => (
              <Input
                {...props}
                value={price}
                inputMode="decimal"
                autoComplete="off"
                onChange={(event) => setPrice(event.target.value)}
              />
            )}
          </Field>
          <Field label="Description" hint="Optional.">
            {(props) => (
              <Textarea
                {...props}
                value={description}
                maxLength={1000}
                onChange={(event) => setDescription(event.target.value)}
              />
            )}
          </Field>
        </>
      }
    >
      <p>
        {item ? "This changes" : "This adds"} the item for <b>{reach}</b>, and
        guests see it straight away.
      </p>
    </ConfirmDialog>
  );
}

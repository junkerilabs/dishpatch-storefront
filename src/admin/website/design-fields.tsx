"use client";

import { ArrowDown, ArrowUp, ImageIcon, X } from "lucide-react";
import { useRef, useState } from "react";
import {
  checkSitePicture,
  signSitePictureUpload,
} from "@/api/generated/endpoints/admin-site-design-controller/admin-site-design-controller";
import { Button, IconButton } from "@/components/admin/button";
import { Field, Input, Select, Textarea } from "@/components/admin/field";
import {
  pictureAccept,
  pictureProblem,
  pictureRefusal,
  sendPicture,
} from "../uploads/picture";
import {
  type DraftErrors,
  type DraftItem,
  type FormField,
  itemFields,
  moved,
  newItem,
} from "./design-rules";

export type Dish = { id: string; name: string };
type Shared = {
  /** "sections.2": where these fields sit in the content, for their errors. */
  path: string;
  errors: DraftErrors;
  dishes: Dish[];
  uploadOrigin: string;
  /** What the pictures belong to, for their names: "Our story". */
  of: string;
};

/**
 * Sends a picture for the home page and answers with its address. It is not
 * on the site until the draft that names it is saved and published.
 */
function usePicture(uploadOrigin: string, onPicked: (url: string) => void) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  async function pick(file: File | undefined) {
    if (!file) return;
    setProblem(undefined);
    const refusal = await pictureRefusal(file);
    if (refusal) return setProblem(refusal);
    setBusy(true);
    try {
      const { data } = await sendPicture(file, {
        storage: uploadOrigin,
        sign: signSitePictureUpload,
        attach: (publicId) => checkSitePicture({ publicId }),
      });
      if (data.imageUrl) onPicked(data.imageUrl);
    } catch (error) {
      setProblem(pictureProblem(error));
    } finally {
      setBusy(false);
    }
  }
  const input = (label: string) => (
    <input
      ref={picker}
      type="file"
      accept={pictureAccept}
      className="sr-only"
      aria-label={label}
      tabIndex={-1}
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        void pick(file);
      }}
    />
  );
  return { input, busy, problem, open: () => picker.current?.click() };
}

const thumb =
  "border-line bg-soft text-mut flex h-[72px] w-28 flex-none items-center justify-center overflow-hidden rounded-md border";

function Picture({
  label,
  hint,
  value,
  error,
  onChange,
  shared,
}: {
  label: string;
  hint?: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  shared: Shared;
}) {
  const picture = usePicture(shared.uploadOrigin, onChange);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className={thumb}>
        {value ? (
          // biome-ignore lint/performance/noImgElement: the picture's host is the backend's storage, which this app does not resize
          <img src={value} alt="" className="size-full object-cover" />
        ) : (
          <ImageIcon aria-hidden="true" className="size-6" />
        )}
      </span>
      <div className="grid min-w-0 gap-1">
        <p className="text-[13px] font-bold">{label}</p>
        <p className="text-mut text-[13px]">
          {hint ?? "JPG, PNG or WebP, up to 10 MB."}
        </p>
        <div className="flex flex-wrap gap-2">
          {picture.input(`${label} file for ${shared.of}`)}
          <Button small busy={picture.busy} onClick={picture.open}>
            {value
              ? `Replace ${label.toLowerCase()}`
              : `Choose a ${label.toLowerCase()}`}
          </Button>
          {value ? (
            <Button small variant="ghost" onClick={() => onChange("")}>
              Remove {label.toLowerCase()}
            </Button>
          ) : null}
        </div>
        {picture.problem || error ? (
          <p role="alert" className="text-badtx text-[13px] font-semibold">
            {picture.problem ?? error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** Several pictures in an order, such as the top of the page's. */
export function Pictures({
  field,
  values,
  onChange,
  shared,
}: {
  field: FormField;
  values: string[];
  onChange: (values: string[]) => void;
  shared: Shared;
}) {
  const picture = usePicture(shared.uploadOrigin, (url) =>
    onChange([...values, url]),
  );
  const full = field.max !== undefined && values.length >= field.max;
  const error = shared.errors[`${shared.path}.${field.name}`];
  return (
    <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
      <legend className="mb-1.5 p-0 text-[13px] font-bold">
        {field.label}
      </legend>
      {values.length > 0 ? (
        <ol className="m-0 flex list-none flex-wrap gap-3 p-0">
          {values.map((url, index) => (
            <li key={url} className="grid gap-1">
              <span className={thumb}>
                {/* biome-ignore lint/performance/noImgElement: the picture's host is the backend's storage, which this app does not resize */}
                <img src={url} alt="" className="size-full object-cover" />
              </span>
              <span className="flex gap-1">
                <IconButton
                  label={`Move photo ${index + 1} earlier`}
                  disabled={index === 0}
                  onClick={() => onChange(moved(values, index, index - 1))}
                >
                  <ArrowUp aria-hidden="true" />
                </IconButton>
                <IconButton
                  label={`Remove photo ${index + 1}`}
                  onClick={() =>
                    onChange(values.filter((_, at) => at !== index))
                  }
                >
                  <X aria-hidden="true" />
                </IconButton>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <div>
        {picture.input(`${field.label} file for ${shared.of}`)}
        <Button
          small
          busy={picture.busy}
          disabled={full}
          onClick={picture.open}
        >
          Add a photo
        </Button>
      </div>
      <p className="text-mut text-[13px]">
        {field.hint} {values.length} of {field.max} used.
      </p>
      {picture.problem || error ? (
        <p role="alert" className="text-badtx text-[13px] font-semibold">
          {picture.problem ?? error}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * The controls for a list of fields, each as the schema says to ask for it.
 * Lists of pictures and of items are drawn by their own pieces.
 */
export function Fields({
  fields,
  values,
  onChange,
  shared,
}: {
  fields: FormField[];
  values: Record<string, string>;
  onChange: (name: string, value: string) => void;
  shared: Shared;
}) {
  return (
    <>
      {fields.map((field) => {
        const value = values[field.name] ?? "";
        const error = shared.errors[`${shared.path}.${field.name}`];
        const set = (next: string) => onChange(field.name, next);
        if (field.control === "items" || field.control === "pictures")
          return null;
        if (field.control === "picture")
          return (
            <Picture
              key={field.name}
              label={field.label}
              hint={field.hint}
              value={value}
              error={error}
              onChange={set}
              shared={shared}
            />
          );
        return (
          <Field
            key={field.name}
            label={field.label}
            hint={field.hint}
            error={error}
          >
            {(props) =>
              field.control === "lines" ? (
                <Textarea
                  {...props}
                  rows={3}
                  maxLength={field.max}
                  value={value}
                  onChange={(event) => set(event.target.value)}
                />
              ) : field.control === "dish" && shared.dishes.length > 0 ? (
                <Select
                  {...props}
                  value={value}
                  onChange={(event) => set(event.target.value)}
                >
                  <option value="">No dish</option>
                  {/* A dish that left the menu stays chosen until changed. */}
                  {value && !shared.dishes.some((dish) => dish.id === value) ? (
                    <option value={value}>A dish no longer on the menu</option>
                  ) : null}
                  {shared.dishes.map((dish) => (
                    <option key={dish.id} value={dish.id}>
                      {dish.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input
                  {...props}
                  maxLength={field.max}
                  spellCheck={field.control === "line" ? undefined : false}
                  value={value}
                  onChange={(event) => set(event.target.value)}
                />
              )
            }
          </Field>
        );
      })}
    </>
  );
}

/** What a section lists, in order: each entry with the item's own fields. */
export function Items({
  field,
  items,
  onChange,
  shared,
}: {
  field: FormField;
  items: DraftItem[];
  onChange: (items: DraftItem[]) => void;
  shared: Shared;
}) {
  const full = field.max !== undefined && items.length >= field.max;
  return (
    <fieldset className="m-0 grid min-w-0 gap-3 border-0 p-0">
      <legend className="mb-1.5 p-0 text-[13px] font-bold">
        {field.label}
      </legend>
      <p className="text-mut -mt-1 text-[13px]">
        {field.hint} Fill in what this section uses and leave the rest empty.
      </p>
      {items.length > 0 ? (
        <ol className="m-0 grid list-none gap-3 p-0">
          {items.map((item, index) => {
            const name = `item ${index + 1} of ${shared.of}`;
            return (
              <li
                key={item.key}
                className="border-line grid gap-3 rounded-md border p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-bold">Item {index + 1}</p>
                  <span className="flex gap-1">
                    <IconButton
                      label={`Move ${name} up`}
                      disabled={index === 0}
                      onClick={() => onChange(moved(items, index, index - 1))}
                    >
                      <ArrowUp aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={`Move ${name} down`}
                      disabled={index === items.length - 1}
                      onClick={() => onChange(moved(items, index, index + 1))}
                    >
                      <ArrowDown aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={`Remove ${name}`}
                      onClick={() =>
                        onChange(items.filter((one) => one.key !== item.key))
                      }
                    >
                      <X aria-hidden="true" />
                    </IconButton>
                  </span>
                </div>
                <Fields
                  fields={itemFields}
                  values={item}
                  onChange={(field, value) =>
                    onChange(
                      items.map((one) =>
                        one.key === item.key ? { ...one, [field]: value } : one,
                      ),
                    )
                  }
                  shared={{
                    ...shared,
                    path: `${shared.path}.items.${index}`,
                    of: name,
                  }}
                />
              </li>
            );
          })}
        </ol>
      ) : null}
      <div>
        <Button
          small
          disabled={full}
          onClick={() => onChange([...items, newItem()])}
        >
          Add an item
        </Button>
      </div>
      {shared.errors[`${shared.path}.items`] ? (
        <p role="alert" className="text-badtx text-[13px] font-semibold">
          {shared.errors[`${shared.path}.items`]}
        </p>
      ) : null}
    </fieldset>
  );
}

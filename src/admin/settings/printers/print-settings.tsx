"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { etagOf, ifMatch } from "@/api/etag";
import {
  getGetPrinterSettingsQueryKey,
  getPrinterSettings,
  replacePrinterSettings,
  useGetPrinterSettings,
} from "@/api/generated/endpoints/printer-settings-controller/printer-settings-controller";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { EditConflict } from "@/components/admin/edit-conflict";
import { Check, Field, Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import { applyFieldErrors, isEditConflict } from "../../problems";
import { useUnsavedChanges } from "../../use-unsaved-changes";
import {
  autoPrintChoices,
  autoPrintNote,
  copiesWarning,
  copyChoices,
  type PrintSettingsValues,
  printSettingsSchema,
  receiptSections,
  settingsDocument,
  settingsValues,
} from "./printer-rules";

const copyWords = (count: number) =>
  count === 0 ? "0 (none)" : count === 1 ? "1" : `${count}`;

/**
 * When a ticket prints by itself, how many copies, large text and what a
 * customer receipt leaves out. One save replaces them all.
 */
export function PrintSettings({
  locationId,
  autoAccept,
}: {
  locationId: string;
  /** Whether orders accept themselves here; unknown while it loads. */
  autoAccept: boolean | undefined;
}) {
  const settings = useGetPrinterSettings(locationId);
  const queries = useQueryClient();
  const [etag, setEtag] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [loadingNewer, setLoadingNewer] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [saved, setSaved] = useState(false);
  const form = useForm<PrintSettingsValues>({
    resolver: zodResolver(printSettingsSchema),
    defaultValues: settingsValues({}),
  });
  useUnsavedChanges(form.formState.isDirty);

  const loaded = settings.data;
  const reset = form.reset;
  useEffect(() => {
    if (!loaded) return;
    setEtag(etagOf(loaded));
    reset(settingsValues(loaded.data));
  }, [loaded, reset]);

  const save = form.handleSubmit(async (values) => {
    setFailure(undefined);
    setSaved(false);
    try {
      const response = await replacePrinterSettings(
        locationId,
        settingsDocument(values, loaded?.data ?? {}),
        ifMatch(etag),
      );
      setEtag(etagOf(response));
      setConflict(false);
      form.reset(settingsValues(response.data));
      setSaved(true);
      queries.setQueryData(getGetPrinterSettingsQueryKey(locationId), response);
    } catch (error) {
      if (isEditConflict(error)) return setConflict(true);
      const rest = applyFieldErrors(
        error,
        form.setError,
        ["headerText", "footerText"],
        {
          "receipt.headerText": "headerText",
          "receipt.footerText": "footerText",
        },
      );
      if (rest.length > 0 || Object.keys(form.formState.errors).length === 0)
        setFailure(error);
    }
  });

  if (settings.isPending)
    return (
      <p role="status" className="text-mut">
        Loading the print settings…
      </p>
    );
  if (settings.isError)
    return (
      <ProblemNotice
        title="The print settings could not be loaded"
        error={settings.error}
        onRetry={() => void settings.refetch()}
      />
    );

  const values = form.watch();
  const set = <K extends keyof PrintSettingsValues>(
    name: K,
    value: PrintSettingsValues[K],
  ) => {
    setSaved(false);
    // biome-ignore lint/suspicious/noExplicitAny: the name and its value are tied by K
    form.setValue(name, value as any, { shouldDirty: true });
  };
  const note = autoPrintNote(values.autoPrint, autoAccept);
  const warning = copiesWarning(values);
  const errors = form.formState.errors;

  return (
    <form onSubmit={save} noValidate className="grid gap-4">
      {conflict ? (
        <EditConflict
          loading={loadingNewer}
          onLoadNewer={async () => {
            setLoadingNewer(true);
            try {
              // Only the version is taken: what was chosen here stays.
              setEtag(etagOf(await getPrinterSettings(locationId)));
              setConflict(false);
            } catch (error) {
              setFailure(error);
            } finally {
              setLoadingNewer(false);
            }
          }}
        />
      ) : null}
      {failure ? <ProblemNotice title="Not saved" error={failure} /> : null}

      <Card>
        <CardHead
          title="When a ticket prints"
          sub="For every printer at this location."
        />
        <fieldset className="m-0 min-w-0 border-0 px-4 pb-4">
          <legend className="sr-only">When a ticket prints</legend>
          <div className="grid gap-1">
            {autoPrintChoices.map((choice) => (
              <label
                key={choice.value}
                className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1.5"
              >
                <input
                  type="radio"
                  name="autoPrint"
                  className="accent-ink mt-1 size-[18px] flex-none"
                  checked={values.autoPrint === choice.value}
                  onChange={() => set("autoPrint", choice.value)}
                />
                <span>
                  <b className="block">{choice.label}</b>
                  <span className="text-mut text-sm">{choice.means}</span>
                </span>
              </label>
            ))}
          </div>
          {note ? (
            <Notice tone={note.tone} quiet className="mt-3">
              <p>{note.text}</p>
            </Notice>
          ) : null}
        </fieldset>
      </Card>

      <Card>
        <CardHead
          title="Copies and text"
          sub="How many of each print for one order, and how large the items are."
        />
        <div className="grid gap-4 px-4 pb-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Kitchen tickets per order"
              hint="On the printers that print kitchen tickets."
            >
              {(field) => (
                <Select
                  {...field}
                  value={values.kitchenCopies}
                  onChange={(event) =>
                    set("kitchenCopies", Number(event.target.value))
                  }
                >
                  {copyChoices.map((count) => (
                    <option key={count} value={count}>
                      {copyWords(count)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field
              label="Customer receipts per order"
              hint="On the printers that print customer receipts."
            >
              {(field) => (
                <Select
                  {...field}
                  value={values.customerCopies}
                  onChange={(event) =>
                    set("customerCopies", Number(event.target.value))
                  }
                >
                  {copyChoices.map((count) => (
                    <option key={count} value={count}>
                      {copyWords(count)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          {warning ? (
            <Notice tone="warn" quiet>
              <p>{warning}</p>
            </Notice>
          ) : null}
          <div className="flex items-center justify-between gap-4">
            <div>
              <b className="block">Large text for items</b>
              <span className="text-mut text-sm">
                Item lines print at double height, easier to read from across
                the kitchen. Each order uses more paper.
              </span>
            </div>
            <Switch
              label="Large text for items"
              checked={values.largeItems}
              onClick={() => set("largeItems", !values.largeItems)}
            />
          </div>
        </div>
      </Card>

      <Card>
        <CardHead
          title="The customer receipt"
          sub="What the receipt says and what it leaves out. Kitchen tickets are not changed by this."
        />
        <div className="grid gap-4 px-4 pb-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <b className="block">Print the guest’s full name</b>
              <span className="text-mut text-sm">
                Off prints “James D.” On prints “James Doe”.
              </span>
            </div>
            <Switch
              label="Print the guest’s full name"
              checked={values.fullCustomerName}
              onClick={() => set("fullCustomerName", !values.fullCustomerName)}
            />
          </div>
          <Field
            label="Extra line at the top"
            hint="Under the restaurant’s details, such as “Order online at …”. Leave it empty for none."
            error={errors.headerText?.message}
          >
            {(field) => (
              <Input
                {...field}
                maxLength={200}
                {...form.register("headerText", {
                  onChange: () => setSaved(false),
                })}
              />
            )}
          </Field>
          <Field
            label="Line at the bottom"
            hint="Replaces the usual thank-you line. Leave it empty to keep that."
            error={errors.footerText?.message}
          >
            {(field) => (
              <Input
                {...field}
                maxLength={200}
                {...form.register("footerText", {
                  onChange: () => setSaved(false),
                })}
              />
            )}
          </Field>
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="p-0 text-[13px] font-bold">
              Leave off the receipt
            </legend>
            <p className="text-mut text-[13px]">
              Everything prints unless it is ticked here.
            </p>
            <div className="mt-1 grid sm:grid-cols-2 sm:gap-x-4">
              {receiptSections.map((section) => (
                <Check
                  key={section.id}
                  label={section.label}
                  checked={values.hiddenSections.includes(section.id)}
                  onChange={(event) =>
                    set(
                      "hiddenSections",
                      event.target.checked
                        ? [...values.hiddenSections, section.id]
                        : values.hiddenSections.filter(
                            (id) => id !== section.id,
                          ),
                    )
                  }
                />
              ))}
            </div>
          </fieldset>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="dark" busy={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Saving…" : "Save print settings"}
        </Button>
        {saved ? (
          <Notice tone="ok" className="py-2">
            <p>Saved. It counts for orders printed from now on.</p>
          </Notice>
        ) : null}
      </div>
    </form>
  );
}

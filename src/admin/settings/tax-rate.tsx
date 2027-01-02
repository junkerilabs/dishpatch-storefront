"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ifMatch } from "@/api/etag";
import { updateLocation } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import type { AdminLocation } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { DetailList } from "@/components/admin/detail-list";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatMoney } from "@/lib/money";
import { percentPattern, percentToRate, rateToPercent } from "@/lib/rate";
import { applyFieldErrors } from "../problems";
import { useUnsavedChanges } from "../use-unsaved-changes";
import { chargesNoTax, requestFrom } from "./location/location-rules";
import { useLocation } from "./location/use-location";
import { OnTheFields, type Shared, useSave } from "./location/use-save";
import { percent } from "./settings-rules";

const schema = z.object({
  taxPercent: z
    .string()
    .trim()
    .regex(
      percentPattern,
      "Enter a percentage from 0 to 100, with up to three decimals.",
    ),
});
type Values = z.infer<typeof schema>;

/** The sales tax a location charges. An owner changes it, a manager reads it. */
export function TaxRate({
  locationId,
  owner,
}: {
  locationId: string;
  owner: boolean;
}) {
  const { admin, place, shared } = useLocation(locationId);
  if (admin.isError)
    return (
      <ProblemNotice
        title="Tax rate could not be loaded"
        error={admin.error}
        onRetry={() => void admin.refetch()}
      />
    );
  return (
    <Card aria-labelledby="tax-title">
      <CardHead id="tax-title" title="Sales taxes" />
      <div className="grid gap-4 px-4 pb-4">
        {place && chargesNoTax(place) ? (
          <Notice tone="warn" title="No sales tax is charged" quiet>
            <p>
              {owner
                ? "Set a rate if this location collects sales tax."
                : "Ask an owner to set a rate if this location collects sales tax."}
            </p>
          </Notice>
        ) : null}
        {!place ? (
          <p role="status" className="text-mut">
            Loading tax rate…
          </p>
        ) : owner ? (
          <RateForm place={place} shared={shared} />
        ) : null}
      </div>
      {place && !owner ? (
        <DetailList
          rows={[["Tax rate", percent(place.taxRate) ?? "Not set"]]}
        />
      ) : null}
    </Card>
  );
}

const EXAMPLE = 20;

/** The tax on the example order, rounded to the cent as the backend does. */
const exampleTax = (taxPercent: string) =>
  (
    Math.round((Math.round(Number(taxPercent) * 1000) * EXAMPLE) / 1000) / 100
  ).toFixed(2);

function RateForm({ place, shared }: { place: AdminLocation; shared: Shared }) {
  const save = useSave(shared.refresh);
  const valuesOf = (location: AdminLocation): Values => ({
    taxPercent: rateToPercent(location.taxRate ?? "0"),
  });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: valuesOf(place),
  });
  const { errors, isDirty } = form.formState;
  useUnsavedChanges(isDirty);
  const money = (amount: string) =>
    formatMoney({ amount, currency: place.currency });

  // A newer copy fills the box unless someone is typing in it.
  const { reset } = form;
  const dirty = useRef(isDirty);
  dirty.current = isDirty;
  const saved = valuesOf(place).taxPercent;
  useEffect(() => {
    if (!dirty.current) reset({ taxPercent: saved });
  }, [saved, reset]);

  const submit = form.handleSubmit((typed) =>
    save.run(async () => {
      try {
        const response = await updateLocation(
          place.id ?? "",
          { ...requestFrom(place), taxRate: percentToRate(typed.taxPercent) },
          ifMatch(shared.etag),
        );
        form.reset(typed);
        shared.apply(response);
      } catch (error) {
        const rest = applyFieldErrors(error, form.setError, ["taxPercent"], {
          taxRate: "taxPercent",
        });
        if (
          rest.length === 0 &&
          error instanceof ApiProblem &&
          error.errors.length > 0
        )
          throw new OnTheFields();
        throw error;
      }
    }),
  );

  const typed = form.watch("taxPercent").trim();
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      {save.notices}
      <Field
        label="Tax rate (%)"
        hint={
          percentPattern.test(typed)
            ? `${money(exampleTax(typed))} on a ${money(EXAMPLE.toFixed(2))} order. Tips, fees and delivery aren’t taxed.`
            : "For example, 8.875"
        }
        error={errors.taxPercent?.message}
        className="max-w-md"
      >
        {(field) => (
          <Input
            {...field}
            inputMode="decimal"
            autoComplete="off"
            maxLength={7}
            {...form.register("taxPercent", { onChange: save.touched })}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="dark" busy={save.busy}>
          {save.busy ? "Saving…" : "Save"}
        </Button>
        {save.saved && !isDirty ? (
          <Notice tone="ok" className="py-2">
            <p>Saved.</p>
          </Notice>
        ) : null}
      </div>
    </form>
  );
}

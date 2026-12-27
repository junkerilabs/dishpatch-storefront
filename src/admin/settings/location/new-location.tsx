"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  createLocation,
  useGetAdminLocation,
} from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import { getListLocationsQueryKey } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { Button, buttonClass } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Field, Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { useMyLocations } from "../../locations";
import { atLeast } from "../../permissions";
import { applyFieldErrors } from "../../problems";
import { useUnsavedChanges } from "../../use-unsaved-changes";
import { addressShape, nameShape, phoneField } from "./details";
import { slugFrom, slugShape, timeZones } from "./location-rules";
import { Refusal } from "./use-save";

const schema = z.object({
  name: nameShape,
  slug: z
    .string()
    .trim()
    .regex(
      slugShape,
      "Small letters, numbers and hyphens, starting and ending with a letter or number.",
    ),
  phone: phoneField,
  ...addressShape,
  timeZone: z.string().min(1, "Choose the time zone."),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Z]{3}$/, "Three capital letters, such as USD."),
  orderPrefix: z
    .string()
    .trim()
    .min(1, "Enter a short prefix, such as MA-.")
    .max(20),
});
type Values = z.infer<typeof schema>;
const fields = Object.keys(schema.shape) as (keyof Values)[];
const renamed: Record<string, keyof Values> = {
  "address.line1": "line1",
  "address.line2": "line2",
  "address.city": "city",
  "address.region": "region",
  "address.postalCode": "postalCode",
  "address.countryCode": "countryCode",
};

/** An owner opens a location. It takes orders once its hours are set. */
export function NewLocation() {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const owner = atLeast(profile, "OWNER");
  const router = useRouter();
  const queries = useQueryClient();
  const { locations } = useMyLocations(profile);
  // The restaurant's first location lends its time zone, country and money.
  const firstId = locations[0]?.id ?? "";
  const first = useGetAdminLocation(firstId, {
    query: { enabled: owner && Boolean(firstId) },
  }).data?.data;
  const [failure, setFailure] = useState<unknown>();
  const [slugTyped, setSlugTyped] = useState(false);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      slug: "",
      phone: "",
      line1: "",
      line2: "",
      city: "",
      region: "",
      postalCode: "",
      countryCode: "",
      timeZone: "",
      currency: "",
      orderPrefix: "",
    },
  });
  const { errors, isDirty, isSubmitting } = form.formState;
  useUnsavedChanges(isDirty && !isSubmitting);

  // Lent values fill only what has not been typed in.
  const { getValues, setValue } = form;
  const lentZone = first?.timeZone;
  const lentCurrency = first?.currency;
  const lentCountry = first?.address?.countryCode;
  useEffect(() => {
    const lend = (
      name: "timeZone" | "currency" | "countryCode",
      value?: string,
    ) => {
      if (value && !getValues(name)) setValue(name, value);
    };
    lend("timeZone", lentZone);
    lend("currency", lentCurrency);
    lend("countryCode", lentCountry);
  }, [lentZone, lentCurrency, lentCountry, getValues, setValue]);

  if (!owner)
    return (
      <PageMain>
        <PageHeader title="Add a location" />
        <Notice tone="info" quiet>
          <p>Only an owner opens a location.</p>
        </Notice>
      </PageMain>
    );

  const submit = form.handleSubmit(async (values) => {
    setFailure(undefined);
    try {
      const created = await createLocation({
        slug: values.slug,
        name: values.name,
        phone: values.phone,
        address: {
          line1: values.line1,
          line2: values.line2 || undefined,
          city: values.city,
          region: values.region,
          postalCode: values.postalCode,
          countryCode: values.countryCode,
        },
        timeZone: values.timeZone,
        currency: values.currency,
        orderPrefix: values.orderPrefix,
      });
      form.reset(values);
      await queries.invalidateQueries({
        queryKey: getListLocationsQueryKey().slice(0, 1),
      });
      router.push(
        `/admin/settings?location=${encodeURIComponent(created.data.id ?? "")}`,
      );
    } catch (error) {
      if (error instanceof ApiProblem && error.code === "LOCATION_SLUG_TAKEN") {
        form.setError(
          "slug",
          {
            type: "server",
            message:
              "Another of your locations, open or archived, already uses that web name.",
          },
          { shouldFocus: true },
        );
        return;
      }
      const rest = applyFieldErrors(error, form.setError, fields, renamed);
      if (
        rest.length === 0 &&
        error instanceof ApiProblem &&
        error.errors.length > 0
      )
        return;
      setFailure(error);
    }
  });

  const text = (
    name: keyof Values,
    label: string,
    more: { hint?: string; type?: string } = {},
  ) => (
    <Field label={label} hint={more.hint} error={errors[name]?.message}>
      {(field) => (
        <Input
          {...field}
          type={more.type}
          autoComplete="off"
          {...form.register(name)}
        />
      )}
    </Field>
  );

  return (
    <PageMain>
      <PageHeader
        title="Add a location"
        sub="It appears on your site at once, and takes orders once its hours are set."
      />
      <form onSubmit={submit} noValidate className="grid max-w-3xl gap-4">
        {failure ? <Refusal title="Not added" error={failure} /> : null}
        <Card className="grid gap-3 p-4">
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Field label="Name" error={errors.name?.message}>
              {(field) => (
                <Input
                  {...field}
                  autoComplete="off"
                  {...form.register("name", {
                    onChange: (event) => {
                      if (!slugTyped)
                        form.setValue("slug", slugFrom(event.target.value));
                    },
                  })}
                />
              )}
            </Field>
            <Field
              label="Web name"
              hint="The location’s part of its address on your site. It cannot be changed later."
              error={errors.slug?.message}
            >
              {(field) => (
                <Input
                  {...field}
                  autoComplete="off"
                  maxLength={63}
                  {...form.register("slug", {
                    onChange: () => setSlugTyped(true),
                  })}
                />
              )}
            </Field>
            {text("phone", "Phone", {
              type: "tel",
              hint: "With the country code, such as +12125550123.",
            })}
            {text("orderPrefix", "Order number prefix", {
              hint: "Starts this location’s order numbers, such as MA-. It cannot be changed later.",
            })}
          </div>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {text("line1", "Street address")}
            {text("line2", "Suite or floor (optional)")}
            {text("city", "City")}
            {text("region", "State or region")}
            {text("postalCode", "Postal code")}
            {text("countryCode", "Country code", {
              hint: "Two capital letters, such as US.",
            })}
          </div>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Field
              label="Time zone"
              hint="Opening hours and order times follow this clock."
              error={errors.timeZone?.message}
            >
              {(field) => (
                <Select {...field} {...form.register("timeZone")}>
                  <option value="">Choose…</option>
                  {timeZones(first?.timeZone).map((zone) => (
                    <option key={zone} value={zone}>
                      {zone.replaceAll("_", " ")}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {text("currency", "Currency", {
              hint: "Three capital letters, such as USD. It cannot be changed later.",
            })}
          </div>
        </Card>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="dark" busy={isSubmitting}>
            {isSubmitting ? "Adding…" : "Add the location"}
          </Button>
          <Link href="/admin/settings" className={buttonClass("ghost")}>
            Cancel
          </Link>
        </div>
      </form>
    </PageMain>
  );
}

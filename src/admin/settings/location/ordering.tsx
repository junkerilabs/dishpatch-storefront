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
import { Check, Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { Switch } from "@/components/admin/switch";
import { applyFieldErrors } from "../../problems";
import { useUnsavedChanges } from "../../use-unsaved-changes";
import {
  DAYS_AHEAD_MAX,
  moneyShape,
  requestFrom,
  TIPS_MAX,
  tipsOf,
} from "./location-rules";
import { OnTheFields, type Shared, useSave } from "./use-save";

const money = z
  .string()
  .trim()
  .regex(moneyShape, "Enter an amount, such as 15 or 15.50.");
const moneyOrNone = z.union([z.literal(""), money]);
const whole = (least: number, most: number) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,4}$/, `Enter a whole number from ${least} to ${most}.`)
    .refine(
      (value) => Number(value) >= least && Number(value) <= most,
      `Enter a whole number from ${least} to ${most}.`,
    );
const wholeOrNone = (least: number, most: number) =>
  z.union([z.literal(""), whole(least, most)]);

const daysAhead = whole(1, DAYS_AHEAD_MAX);
const schema = z
  .object({
    acceptingOrders: z.boolean(),
    acceptsPickup: z.boolean(),
    acceptsDelivery: z.boolean(),
    autoAcceptOrders: z.boolean(),
    laterOrders: z.boolean(),
    daysAhead: z.string().trim(),
    online: z.boolean(),
    cashOnPickup: z.boolean(),
    cashOnDelivery: z.boolean(),
    tipsEnabled: z.boolean(),
    tips: z.string(),
    minOrderAmount: money,
    pickupMinOrderAmount: moneyOrNone,
    deliveryMinOrderAmount: moneyOrNone,
    deliveryFee: money,
    preparationMinutes: whole(1, 1440),
    pickupPreparationMinutes: wholeOrNone(1, 1440),
    deliveryPreparationMinutes: wholeOrNone(1, 1440),
    lastOrderBufferMinutes: whole(0, 240),
  })
  .superRefine((values, context) => {
    // Asked for only while it shows; switched off, the saved days are kept.
    if (values.laterOrders) {
      const days = daysAhead.safeParse(values.daysAhead);
      for (const { message } of days.error?.issues ?? [])
        context.addIssue({ code: "custom", path: ["daysAhead"], message });
    }
    const tips = tipsOf(values.tips);
    if (!tips)
      context.addIssue({
        code: "custom",
        path: ["tips"],
        message: `Enter up to ${TIPS_MAX} whole numbers from 1 to 100, such as 10, 15, 20.`,
      });
    else if (values.tipsEnabled && tips.length === 0)
      context.addIssue({
        code: "custom",
        path: ["tips"],
        message: "Enter at least one percentage, or turn off tips.",
      });
  });
type Values = z.infer<typeof schema>;
const fields = Object.keys(schema.shape) as (keyof Values)[];
const renamed: Record<string, keyof Values> = {
  "tips.percentages": "tips",
  "paymentMethods.online": "online",
  "scheduledOrders.daysAhead": "daysAhead",
};
type Flag = {
  [Key in keyof Values]: Values[Key] extends boolean ? Key : never;
}[keyof Values];

const text = (value: number | string | undefined) =>
  value === undefined || value === null ? "" : String(value);

function valuesOf(place: AdminLocation): Values {
  const settings = place.settings;
  return {
    acceptingOrders: place.acceptingOrders ?? true,
    acceptsPickup: place.acceptsPickup ?? false,
    acceptsDelivery: place.acceptsDelivery ?? false,
    // On unless the location has said otherwise.
    autoAcceptOrders: place.autoAcceptOrders ?? true,
    laterOrders: settings?.scheduledOrders?.enabled ?? false,
    daysAhead: text(savedDaysAhead(place)),
    online: settings?.paymentMethods?.online ?? false,
    cashOnPickup: settings?.paymentMethods?.cashOnPickup ?? false,
    cashOnDelivery: settings?.paymentMethods?.cashOnDelivery ?? false,
    tipsEnabled: settings?.tips?.enabled ?? false,
    tips: (settings?.tips?.percentages ?? []).join(", "),
    minOrderAmount: text(place.minOrderAmount) || "0",
    pickupMinOrderAmount: text(place.pickupMinOrderAmount),
    deliveryMinOrderAmount: text(place.deliveryMinOrderAmount),
    deliveryFee: text(place.deliveryFee) || "0",
    preparationMinutes: text(place.preparationMinutes) || "20",
    pickupPreparationMinutes: text(place.pickupPreparationMinutes),
    deliveryPreparationMinutes: text(place.deliveryPreparationMinutes),
    lastOrderBufferMinutes: text(place.lastOrderBufferMinutes) || "0",
  };
}

/** The days ahead the location holds, or the backend's own start of 14. */
const savedDaysAhead = (place: AdminLocation) =>
  place.settings?.scheduledOrders?.daysAhead ?? 14;

const numberOrNone = (value: string) =>
  value === "" ? undefined : Number(value);

/**
 * How a location takes orders: pickup and delivery, automatic acceptance,
 * orders for later, ways to pay, tips, smallest orders and preparation times. Each says what
 * guests will see.
 */
export function Ordering({
  place,
  shared,
}: {
  place: AdminLocation;
  shared: Shared;
}) {
  const save = useSave(shared.refresh);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: valuesOf(place),
  });
  const { errors, isDirty } = form.formState;
  useUnsavedChanges(isDirty);
  const reset = form.reset;
  const dirty = useRef(isDirty);
  dirty.current = isDirty;
  useEffect(() => {
    if (!dirty.current) reset(valuesOf(place));
  }, [place, reset]);
  const values = form.watch();
  const currency = place.currency ?? "USD";

  const submit = form.handleSubmit(async (typed) => {
    await save.run(async () => {
      try {
        const response = await updateLocation(
          place.id ?? "",
          {
            ...requestFrom(place),
            acceptingOrders: typed.acceptingOrders,
            acceptsPickup: typed.acceptsPickup,
            acceptsDelivery: typed.acceptsDelivery,
            autoAcceptOrders: typed.autoAcceptOrders,
            scheduledOrders: {
              enabled: typed.laterOrders,
              daysAhead: typed.laterOrders
                ? Number(typed.daysAhead)
                : savedDaysAhead(place),
            },
            paymentMethods: {
              online: typed.online,
              cashOnPickup: typed.cashOnPickup,
              cashOnDelivery: typed.cashOnDelivery,
            },
            tips: {
              enabled: typed.tipsEnabled,
              percentages: tipsOf(typed.tips) ?? [],
            },
            minOrderAmount: typed.minOrderAmount,
            pickupMinOrderAmount: typed.pickupMinOrderAmount || undefined,
            deliveryMinOrderAmount: typed.deliveryMinOrderAmount || undefined,
            deliveryFee: typed.deliveryFee,
            preparationMinutes: Number(typed.preparationMinutes),
            pickupPreparationMinutes: numberOrNone(
              typed.pickupPreparationMinutes,
            ),
            deliveryPreparationMinutes: numberOrNone(
              typed.deliveryPreparationMinutes,
            ),
            lastOrderBufferMinutes: Number(typed.lastOrderBufferMinutes),
          },
          ifMatch(shared.etag),
        );
        form.reset(typed);
        shared.apply(response);
      } catch (error) {
        const rest = applyFieldErrors(error, form.setError, fields, renamed);
        if (
          rest.length === 0 &&
          error instanceof ApiProblem &&
          error.errors.length > 0
        )
          throw new OnTheFields();
        throw error;
      }
    });
  });

  const flip = (name: Flag) => {
    save.touched();
    form.setValue(name, !values[name], { shouldDirty: true });
  };
  const row = (name: Flag, label: string, says?: string) => (
    <li className="border-line flex items-center justify-between gap-4 border-t py-2">
      <div>
        <b className="block">{label}</b>
        {says ? <span className="text-mut text-sm">{says}</span> : null}
      </div>
      <Switch label={label} checked={values[name]} onClick={() => flip(name)} />
    </li>
  );
  const input = (
    name: Exclude<keyof Values, Flag>,
    label: string,
    hint?: string,
    more: { inputMode: "decimal" | "numeric" | "text" } = {
      inputMode: "numeric",
    },
  ) => (
    <Field
      label={label}
      hint={hint}
      error={errors[name]?.message}
      className="max-w-md"
    >
      {(field) => (
        <Input
          {...field}
          inputMode={more.inputMode}
          autoComplete="off"
          {...form.register(name, { onChange: save.touched })}
        />
      )}
    </Field>
  );
  const noWay = !values.acceptsPickup && !values.acceptsDelivery;
  const noPay =
    !values.online && !values.cashOnPickup && !values.cashOnDelivery;

  return (
    <Card aria-labelledby="ordering-title">
      <CardHead id="ordering-title" title="Ordering" />
      <form onSubmit={submit} noValidate className="grid gap-4 px-4 pb-4">
        {save.notices}
        <ul className="m-0 list-none p-0">
          {row("acceptingOrders", "Online ordering")}
          {row("acceptsPickup", "Pickup")}
          {row("acceptsDelivery", "Delivery")}
          {row(
            "autoAcceptOrders",
            "Auto-accept orders",
            "New orders go to the kitchen without staff review.",
          )}
        </ul>
        {noWay ? (
          <Notice tone="warn" quiet>
            <p>Turn on pickup or delivery so guests can order.</p>
          </Notice>
        ) : null}

        <fieldset className="m-0 grid min-w-0 gap-1 border-0 p-0">
          <legend className="p-0 text-[15px] font-bold">Payment methods</legend>
          <Check
            label="Card"
            checked={values.online}
            onChange={() => flip("online")}
          />
          <Check
            label="Cash at pickup"
            checked={values.cashOnPickup}
            onChange={() => flip("cashOnPickup")}
          />
          <Check
            label="Cash on delivery"
            checked={values.cashOnDelivery}
            onChange={() => flip("cashOnDelivery")}
          />
          {values.online ? (
            <p className="text-mut text-sm">
              Card payments must be set up in Payments.
            </p>
          ) : null}
          {noPay ? (
            <Notice tone="warn" quiet>
              <p>Choose a payment method so guests can check out.</p>
            </Notice>
          ) : null}
        </fieldset>

        <div className="grid gap-2">
          <ul className="m-0 list-none p-0">
            {row(
              "laterOrders",
              "Allow order scheduling",
              "Let guests choose a later pickup or delivery time.",
            )}
          </ul>
          {values.laterOrders
            ? input("daysAhead", "Maximum days ahead", `1 to ${DAYS_AHEAD_MAX}`)
            : null}
        </div>

        <div className="grid gap-2">
          <ul className="m-0 list-none p-0">{row("tipsEnabled", "Tips")}</ul>
          {values.tipsEnabled
            ? input("tips", "Tip percentages", "For example, 10, 15, 20", {
                inputMode: "text",
              })
            : null}
        </div>

        <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {input("preparationMinutes", "Prep time (minutes)")}
          {input(
            "pickupPreparationMinutes",
            "Pickup prep time (minutes)",
            "Optional",
          )}
          {input(
            "deliveryPreparationMinutes",
            "Delivery prep time (minutes)",
            "Optional. Include driving time.",
          )}
          {input(
            "minOrderAmount",
            `Minimum order amount (${currency})`,
            undefined,
            {
              inputMode: "decimal",
            },
          )}
          {input(
            "pickupMinOrderAmount",
            `Minimum pickup order amount (${currency})`,
            "Optional",
            { inputMode: "decimal" },
          )}
          {input(
            "deliveryMinOrderAmount",
            `Minimum delivery order amount (${currency})`,
            "Optional. Delivery zones can override this.",
            { inputMode: "decimal" },
          )}
          {input(
            "deliveryFee",
            `Delivery fee (${currency})`,
            "Delivery zones can override this.",
            { inputMode: "decimal" },
          )}
          {input(
            "lastOrderBufferMinutes",
            "Cutoff time before closing (minutes)",
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="dark" busy={save.busy}>
            {save.busy ? "Saving…" : "Save ordering"}
          </Button>
          {save.saved && !isDirty ? (
            <Notice tone="ok" className="py-2">
              <p>Saved.</p>
            </Notice>
          ) : null}
        </div>
      </form>
    </Card>
  );
}

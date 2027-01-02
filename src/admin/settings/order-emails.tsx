"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { etagOf, ifMatch } from "@/api/etag";
import { updateLocation } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import {
  changeLocationEmailSettings,
  getGetLocationEmailSettingsQueryKey,
  getLocationEmailSettings,
  useGetLocationEmailSettings,
} from "@/api/generated/endpoints/order-email-settings-controller/order-email-settings-controller";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { EditConflict } from "@/components/admin/edit-conflict";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import { applyFieldErrors, isEditConflict } from "../problems";
import { useUnsavedChanges } from "../use-unsaved-changes";
import { requestFrom } from "./location/location-rules";
import { useLocation } from "./location/use-location";
import { useSave } from "./location/use-save";

const schema = z.object({
  orderConfirmed: z.boolean(),
  orderReady: z.boolean(),
  orderOutForDelivery: z.boolean(),
  // Empty means replies go to the sender's own address.
  replyTo: z.union([
    z.literal(""),
    z.email("Enter an email address, or leave this blank.").max(254),
  ]),
});
type Values = z.infer<typeof schema>;
type Email = "orderConfirmed" | "orderReady" | "orderOutForDelivery";

const emails: readonly { name: Email; label: string }[] = [
  { name: "orderConfirmed", label: "Order accepted" },
  { name: "orderReady", label: "Ready for pickup" },
  { name: "orderOutForDelivery", label: "Out for delivery" },
];

/**
 * Which order emails a location sends, and where a guest's reply goes. One
 * switch stops them all. While it is on, the confirmation when an order is
 * placed, and the email when it is cancelled, are always sent.
 */
export function OrderEmails({ locationId }: { locationId: string }) {
  const settings = useGetLocationEmailSettings(locationId);
  const { admin, place, shared } = useLocation(locationId);
  const all = useSave(shared.refresh);
  const queries = useQueryClient();
  const [etag, setEtag] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [loadingNewer, setLoadingNewer] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [saved, setSaved] = useState(false);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      orderConfirmed: true,
      orderReady: true,
      orderOutForDelivery: true,
      replyTo: "",
    },
  });
  useUnsavedChanges(form.formState.isDirty);

  // Fill the form once the saved settings arrive, and again for another
  // location. What a person has typed is never replaced under them.
  const loaded = settings.data;
  const reset = form.reset;
  useEffect(() => {
    if (!loaded) return;
    setEtag(etagOf(loaded));
    reset({
      orderConfirmed: loaded.data.orderConfirmed ?? false,
      orderReady: loaded.data.orderReady ?? false,
      orderOutForDelivery: loaded.data.orderOutForDelivery ?? false,
      replyTo: loaded.data.replyTo ?? "",
    });
  }, [loaded, reset]);

  const save = form.handleSubmit(async (values) => {
    setFailure(undefined);
    setSaved(false);
    try {
      const response = await changeLocationEmailSettings(
        locationId,
        { ...values, replyTo: values.replyTo || undefined },
        ifMatch(etag),
      );
      setEtag(etagOf(response));
      setConflict(false);
      form.reset(values);
      setSaved(true);
      queries.setQueryData(
        getGetLocationEmailSettingsQueryKey(locationId),
        response,
      );
    } catch (error) {
      if (isEditConflict(error)) return setConflict(true);
      const rest = applyFieldErrors(error, form.setError, ["replyTo"]);
      if (rest.length > 0 || !form.formState.errors.replyTo) setFailure(error);
    }
  });

  if (settings.isPending || admin.isPending)
    return (
      <p role="status" className="text-mut">
        Loading email notifications…
      </p>
    );
  if (settings.isError)
    return (
      <ProblemNotice
        title="Email notifications could not be loaded"
        error={settings.error}
        onRetry={() => void settings.refetch()}
      />
    );
  if (!place)
    return (
      <ProblemNotice
        title="Email notifications could not be loaded"
        error={admin.error}
        onRetry={() => void admin.refetch()}
      />
    );

  const on = place.settings?.sendOrderEmails ?? true;
  // Saved at once: it is one choice, and turning emails off can be urgent.
  const switchAll = () =>
    all.run(async () =>
      shared.apply(
        await updateLocation(
          locationId,
          { ...requestFrom(place), sendOrderEmails: !on },
          ifMatch(shared.etag),
        ),
      ),
    );
  const values = form.watch();
  return (
    <form onSubmit={save} noValidate className="grid max-w-3xl gap-4">
      {conflict ? (
        <EditConflict
          loading={loadingNewer}
          onLoadNewer={async () => {
            setLoadingNewer(true);
            try {
              // Only the version is taken: the switches stay as set here.
              setEtag(etagOf(await getLocationEmailSettings(locationId)));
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
        <CardHead title="Email notifications" />
        <ul className="m-0 list-none p-0">
          <li className="border-line border-t px-4 py-3">
            <div className="flex items-center justify-between gap-4">
              <b>Send emails to guests</b>
              <Switch
                label="Send emails to guests"
                checked={on}
                disabled={all.busy}
                onClick={() => void switchAll()}
              />
            </div>
            <div className="mt-2 grid gap-2 empty:hidden">
              {all.notices}
              {all.saved ? (
                <Notice tone="ok" className="py-2">
                  <p>
                    {on
                      ? "Emails to guests are on."
                      : "Emails to guests are off."}
                  </p>
                </Notice>
              ) : null}
            </div>
          </li>
          <li className="border-line flex items-center justify-between gap-4 border-t px-4 py-3">
            <b>Order confirmation and cancellation</b>
            <span className="text-mut text-sm font-semibold whitespace-nowrap">
              {on ? "Always on" : "Off"}
            </span>
          </li>
          {emails.map((email) => (
            <li
              key={email.name}
              className="border-line flex items-center justify-between gap-4 border-t px-4 py-3"
            >
              <div>
                <b className="block">{email.label}</b>
                {email.name === "orderConfirmed" &&
                on &&
                place.autoAcceptOrders ? (
                  <span className="text-mut text-sm">
                    Orders are auto-accepted, so guests get this with their
                    confirmation.
                  </span>
                ) : null}
              </div>
              <Switch
                label={email.label}
                checked={on && values[email.name]}
                disabled={!on}
                onClick={() => {
                  setSaved(false);
                  form.setValue(email.name, !values[email.name], {
                    shouldDirty: true,
                  });
                }}
              />
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHead title="Replies" />
        <div className="px-4 pb-4">
          <Field
            label="Reply-to email"
            hint="Leave blank to use the sender address."
            error={form.formState.errors.replyTo?.message}
          >
            {(field) => (
              <Input
                {...field}
                type="email"
                autoComplete="off"
                maxLength={254}
                className="max-w-md"
                {...form.register("replyTo", {
                  onChange: () => setSaved(false),
                })}
              />
            )}
          </Field>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="dark" busy={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Saving…" : "Save"}
        </Button>
        {saved ? (
          <Notice tone="ok" className="py-2">
            <p>Saved.</p>
          </Notice>
        ) : null}
      </div>
    </form>
  );
}

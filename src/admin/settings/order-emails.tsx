"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { etagOf, ifMatch } from "@/api/etag";
import { useGetAdminLocation } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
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

const schema = z.object({
  orderConfirmed: z.boolean(),
  orderReady: z.boolean(),
  orderOutForDelivery: z.boolean(),
  // Empty means replies go to the sender's own address.
  replyTo: z.union([
    z.literal(""),
    z.email("Enter an email address, or leave this empty.").max(254),
  ]),
});
type Values = z.infer<typeof schema>;
type Email = "orderConfirmed" | "orderReady" | "orderOutForDelivery";

const emails: readonly { name: Email; label: string; when: string }[] = [
  {
    name: "orderConfirmed",
    label: "Order accepted",
    when: "Sent when the order is accepted.",
  },
  {
    name: "orderReady",
    label: "Ready for pickup",
    when: "Sent when a pickup order is marked ready.",
  },
  {
    name: "orderOutForDelivery",
    label: "Out for delivery",
    when: "Sent when a delivery order is sent out.",
  },
];

/**
 * Which order emails a location sends, and where a guest's reply goes. The
 * confirmation when an order is placed, and the one when it is cancelled,
 * are always sent.
 */
export function OrderEmails({
  locationId,
  locationName,
}: {
  locationId: string;
  locationName: string;
}) {
  const settings = useGetLocationEmailSettings(locationId);
  const place = useGetAdminLocation(locationId);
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

  if (settings.isPending)
    return (
      <p role="status" className="text-mut">
        Loading the order emails…
      </p>
    );
  if (settings.isError)
    return (
      <ProblemNotice
        title="The order emails could not be loaded"
        error={settings.error}
        onRetry={() => void settings.refetch()}
      />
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
        <CardHead
          title="Emails to guests"
          sub={`What ${locationName} sends as an order moves along.`}
        />
        <ul className="m-0 list-none p-0">
          <li className="border-line flex items-center justify-between gap-4 border-t px-4 py-3">
            <div>
              <b className="block">Order placed, and order cancelled</b>
              <span className="text-mut text-sm">
                Always sent. A guest needs both, so they cannot be switched off.
              </span>
            </div>
            <span className="text-mut text-sm font-semibold whitespace-nowrap">
              Always on
            </span>
          </li>
          {emails.map((email) => (
            <li
              key={email.name}
              className="border-line flex items-center justify-between gap-4 border-t px-4 py-3"
            >
              <div>
                <b className="block">{email.label}</b>
                <span className="text-mut text-sm">{email.when}</span>
                {email.name === "orderConfirmed" &&
                place.data?.data.autoAcceptOrders ? (
                  <span className="text-ink2 mt-1 block text-sm">
                    Orders are accepted by themselves at this location, so this
                    email arrives right beside the “order placed” one.
                  </span>
                ) : null}
              </div>
              <Switch
                label={email.label}
                checked={values[email.name]}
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
            label="Reply-to address"
            hint="When a guest answers an order email, the answer goes here. Leave it empty and replies go to the address the emails are sent from."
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
          {form.formState.isSubmitting ? "Saving…" : "Save order emails"}
        </Button>
        {saved ? (
          <Notice tone="ok" className="py-2">
            <p>Saved. It counts for emails sent from now on.</p>
          </Notice>
        ) : null}
      </div>
    </form>
  );
}

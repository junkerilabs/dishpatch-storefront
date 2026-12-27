"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CameraIcon, ImageIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ifMatch } from "@/api/etag";
import {
  removeLocationImage,
  setLocationImage,
  signLocationImageUpload,
} from "@/api/generated/endpoints/location-image-controller/location-image-controller";
import { updateLocation } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import { geocodeLocation } from "@/api/generated/endpoints/location-maps-controller/location-maps-controller";
import type { AdminLocation } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Field, Input, Select, Textarea } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { applyFieldErrors } from "../../problems";
import {
  noPictureStorage,
  pictureAccept,
  pictureProblem,
  pictureRefusal,
  sendPicture,
} from "../../uploads/picture";
import { useUnsavedChanges } from "../../use-unsaved-changes";
import { phoneShape, requestFrom, timeZones } from "./location-rules";
import { OnTheFields, Refusal, type Shared, useSave } from "./use-save";

const link = z.union([
  z.literal(""),
  z
    .string()
    .max(500)
    .regex(/^https:\/\/\S+$/, "Start with https:// and leave out spaces."),
]);

export const addressShape = {
  line1: z.string().trim().min(1, "Enter the street address.").max(200),
  line2: z.string().trim().max(200),
  city: z.string().trim().min(1, "Enter the city.").max(100),
  region: z.string().trim().min(1, "Enter the state or region.").max(100),
  postalCode: z.string().trim().min(1, "Enter the postal code.").max(20),
  countryCode: z
    .string()
    .trim()
    .regex(/^[A-Z]{2}$/, "Two capital letters, such as US."),
};
export const nameShape = z
  .string()
  .trim()
  .min(1, "Enter the location’s name.")
  .max(200);
export const phoneField = z
  .string()
  .trim()
  .regex(
    phoneShape,
    "With the country code and no spaces, such as +12125550123.",
  );

const schema = z.object({
  name: nameShape,
  description: z.string().max(2000),
  phone: phoneField,
  email: z.union([
    z.literal(""),
    z.email("Enter an email address, or leave this empty.").max(254),
  ]),
  ...addressShape,
  timeZone: z.string().min(1, "Choose the time zone."),
  website: link,
  facebook: link,
  instagram: link,
  x: link,
});
type Values = z.infer<typeof schema>;
const fields = Object.keys(schema.shape) as (keyof Values)[];
/** The backend's names for the fields this form names differently. */
const renamed: Record<string, keyof Values> = {
  "address.line1": "line1",
  "address.line2": "line2",
  "address.city": "city",
  "address.region": "region",
  "address.postalCode": "postalCode",
  "address.countryCode": "countryCode",
  "socialLinks.website": "website",
  "socialLinks.facebook": "facebook",
  "socialLinks.instagram": "instagram",
  "socialLinks.x": "x",
};

function valuesOf(place: AdminLocation): Values {
  const links = place.settings?.socialLinks;
  return {
    name: place.name ?? "",
    description: place.description ?? "",
    phone: place.phone ?? "",
    email: place.email ?? "",
    line1: place.address?.line1 ?? "",
    line2: place.address?.line2 ?? "",
    city: place.address?.city ?? "",
    region: place.address?.region ?? "",
    postalCode: place.address?.postalCode ?? "",
    countryCode: place.address?.countryCode ?? "",
    timeZone: place.timeZone ?? "",
    website: links?.website ?? "",
    facebook: links?.facebook ?? "",
    instagram: links?.instagram ?? "",
    x: links?.x ?? "",
  };
}

/** A location's name, address, contact details, links, photo and map point. */
export function Details({
  place,
  shared,
  uploadOrigin,
}: {
  place: AdminLocation;
  shared: Shared;
  /** The picture storage this site may send photos to, or "" for none. */
  uploadOrigin: string;
}) {
  const id = place.id ?? "";
  const save = useSave(shared.refresh);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: valuesOf(place),
  });
  const { errors, isDirty } = form.formState;
  useUnsavedChanges(isDirty);

  // A newer copy fills the form only while nothing typed would be lost.
  const reset = form.reset;
  const dirty = useRef(isDirty);
  dirty.current = isDirty;
  useEffect(() => {
    if (!dirty.current) reset(valuesOf(place));
  }, [place, reset]);

  const submit = form.handleSubmit(async (values) => {
    await save.run(async () => {
      try {
        const response = await updateLocation(
          id,
          {
            ...requestFrom(place),
            name: values.name,
            description: values.description.trim() || undefined,
            phone: values.phone,
            email: values.email || undefined,
            address: {
              line1: values.line1,
              line2: values.line2 || undefined,
              city: values.city,
              region: values.region,
              postalCode: values.postalCode,
              countryCode: values.countryCode,
            },
            timeZone: values.timeZone,
            socialLinks: {
              website: values.website || undefined,
              facebook: values.facebook || undefined,
              instagram: values.instagram || undefined,
              x: values.x || undefined,
            },
          },
          ifMatch(shared.etag),
        );
        form.reset(values);
        shared.apply(response);
      } catch (error) {
        const rest = applyFieldErrors(error, form.setError, fields, renamed);
        // A refusal that named only this form's fields is shown on them.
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

  const text = (
    name: keyof Values,
    label: string,
    more: { hint?: string; type?: string; autoComplete?: string } = {},
  ) => (
    <Field label={label} hint={more.hint} error={errors[name]?.message}>
      {(field) => (
        <Input
          {...field}
          type={more.type}
          autoComplete={more.autoComplete ?? "off"}
          {...form.register(name, { onChange: save.touched })}
        />
      )}
    </Field>
  );

  return (
    <Card aria-labelledby="details-title">
      <CardHead
        id="details-title"
        title="Details"
        sub="What guests see on your site and in their order emails."
      />
      <div className="grid gap-4 px-4 pb-4">
        <Photo place={place} shared={shared} uploadOrigin={uploadOrigin} />
        <form onSubmit={submit} noValidate className="grid gap-3">
          {save.notices}
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {text("name", "Name")}
            {text("phone", "Phone", {
              type: "tel",
              hint: "With the country code, such as +12125550123.",
            })}
          </div>
          <Field
            label="About this location (optional)"
            hint="A few lines for the location’s page on your site."
            error={errors.description?.message}
          >
            {(field) => (
              <Textarea
                {...field}
                maxLength={2000}
                {...form.register("description", { onChange: save.touched })}
              />
            )}
          </Field>
          {text("email", "Email for guests (optional)", { type: "email" })}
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
          <Field
            label="Time zone"
            hint="Opening hours and order times follow this clock."
            error={errors.timeZone?.message}
          >
            {(field) => (
              <Select
                {...field}
                className="max-w-md"
                {...form.register("timeZone", { onChange: save.touched })}
              >
                {timeZones(place.timeZone).map((zone) => (
                  <option key={zone} value={zone}>
                    {zone.replaceAll("_", " ")}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {text("website", "Website link (optional)", { type: "url" })}
            {text("instagram", "Instagram link (optional)", { type: "url" })}
            {text("facebook", "Facebook link (optional)", { type: "url" })}
            {text("x", "X link (optional)", { type: "url" })}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="dark" busy={save.busy}>
              {save.busy ? "Saving…" : "Save details"}
            </Button>
            {save.saved && !isDirty ? (
              <Notice tone="ok" className="py-2">
                <p>Saved. Your site shows the new details.</p>
              </Notice>
            ) : null}
          </div>
        </form>
        <OnTheMap place={place} shared={shared} moved={isDirty} />
      </div>
    </Card>
  );
}

function Photo({
  place,
  shared,
  uploadOrigin,
}: {
  place: AdminLocation;
  shared: Shared;
  uploadOrigin: string;
}) {
  const id = place.id ?? "";
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"send" | "remove">();
  const [problem, setProblem] = useState<string>();
  const [noStorage, setNoStorage] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setProblem(undefined);
    const refusal = await pictureRefusal(file);
    if (refusal) return setProblem(refusal);
    setBusy("send");
    try {
      shared.apply(
        await sendPicture(file, {
          storage: uploadOrigin,
          sign: (request) => signLocationImageUpload(id, request),
          attach: (publicId) => setLocationImage(id, { publicId }),
        }),
      );
    } catch (error) {
      if (noPictureStorage(error)) setNoStorage(true);
      setProblem(pictureProblem(error));
    } finally {
      setBusy(undefined);
    }
  }

  async function remove() {
    setBusy("remove");
    setProblem(undefined);
    try {
      shared.apply(await removeLocationImage(id));
    } catch (error) {
      setProblem(pictureProblem(error));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="flex flex-wrap items-start gap-4">
      <span className="bg-soft text-mut flex h-[112px] w-[168px] flex-none items-center justify-center overflow-hidden rounded-md">
        {place.imageUrl ? (
          // biome-ignore lint/performance/noImgElement: the photo's host is the backend's storage, which this app does not resize
          <img
            src={place.imageUrl}
            alt={`${place.name ?? "The location"} as guests see it`}
            width={168}
            height={112}
            decoding="async"
            className="size-full object-cover"
          />
        ) : (
          <ImageIcon aria-hidden="true" className="size-7" />
        )}
      </span>
      <div className="grid min-w-0 flex-[1_1_240px] gap-2">
        <p className="text-mut text-sm">
          The photo on the location’s page and in your list of locations. JPG,
          PNG or WebP, up to 10 MB.
        </p>
        <input
          ref={picker}
          type="file"
          accept={pictureAccept}
          className="sr-only"
          aria-label="Photo file"
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            void pick(file);
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            small
            busy={busy === "send"}
            disabled={noStorage || busy !== undefined}
            onClick={() => picker.current?.click()}
          >
            <CameraIcon aria-hidden="true" className="size-4" />
            {busy === "send"
              ? "Sending…"
              : place.imageUrl
                ? "Change photo"
                : "Add a photo"}
          </Button>
          {place.imageUrl ? (
            <Button
              small
              variant="ghost"
              busy={busy === "remove"}
              disabled={busy !== undefined}
              onClick={() => void remove()}
            >
              Remove photo
            </Button>
          ) : null}
        </div>
        {problem ? (
          <Notice title="The photo was not saved">
            <p>{problem}</p>
          </Notice>
        ) : null}
      </div>
    </div>
  );
}

/** Whether the location has a point on the map, and a way to give it one. */
function OnTheMap({
  place,
  shared,
  moved,
}: {
  place: AdminLocation;
  shared: Shared;
  /** The address in the form is not the saved one. */
  moved: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const placed = Boolean(place.latitude && place.longitude);

  async function find() {
    setBusy(true);
    setFailure(undefined);
    try {
      shared.apply(await geocodeLocation(place.id ?? ""));
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-line grid gap-2 border-t pt-3">
      <h3 className="text-[15px] font-bold">On the map</h3>
      {failure ? <Refusal title="Not placed" error={failure} /> : null}
      <p className="text-mut text-sm">
        {placed
          ? "This location is on the map. Guests see it there, and delivery distances are measured from it. Changing the address takes it off until it is placed again."
          : "This location is not on the map yet, so guests see no map for it and delivery distances cannot be measured."}
      </p>
      <Button
        small
        className="justify-self-start"
        busy={busy}
        disabled={moved}
        onClick={() => void find()}
      >
        {busy
          ? "Looking up the address…"
          : placed
            ? "Place it again from the address"
            : "Place it from the address"}
      </Button>
      {moved ? (
        <p className="text-mut text-sm">Save the details first.</p>
      ) : null}
    </div>
  );
}

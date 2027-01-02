"use client";

import { useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { etagOf } from "@/api/etag";
import { checkDelivery } from "@/api/generated/endpoints/delivery-check-controller/delivery-check-controller";
import {
  createDeliveryZone,
  deleteDeliveryZone,
  getListDeliveryZonesQueryKey,
  listDeliveryZones,
  updateDeliveryZone,
  useListDeliveryZones,
} from "@/api/generated/endpoints/delivery-zone-controller/delivery-zone-controller";
import {
  getGetAdminLocationQueryKey,
  useGetAdminLocation,
} from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import {
  geocodeLocation,
  useGetMapsConfig,
} from "@/api/generated/endpoints/location-maps-controller/location-maps-controller";
import type {
  AdminLocation,
  DeliveryCheckResponse,
  DeliveryZoneResponse,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { Button, linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { type Column, DataTable } from "@/components/admin/data-table";
import { EditConflict } from "@/components/admin/edit-conflict";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { Pick } from "@/components/admin/pick";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { isEditConflict, problemText } from "../../problems";
import { useUnsavedChanges } from "../../use-unsaved-changes";
import { locationProblem } from "../location/location-rules";
import {
  checkWords,
  checkZone,
  distanceOf,
  emptyZone,
  formOf,
  MOST_ZONES,
  metersOf,
  OVERLAP_RULE,
  overlapNotes,
  pointOf,
  reachWords,
  requestOf,
  sameZone,
  startingArea,
  termsOf,
  unitFor,
  type ZoneErrors,
  type ZoneForm,
  zoneProblem,
} from "./zone-rules";

// Google's map is only fetched when there is a key and a place to show.
const ZoneMap = dynamic(
  () => import("./zone-map").then((module) => module.ZoneMap),
  { ssr: false },
);

/**
 * The versions of the zones saved from this page. The list carries none, so
 * a zone only read is saved after checking that it has not changed.
 */
const versions = new Map<string, string>();
/** For tests: each starts knowing no versions. */
export const forgetVersions = () => versions.clear();

function Refusal({ title, error }: { title: string; error: unknown }) {
  return (
    <Notice
      title={title}
      requestId={error instanceof ApiProblem ? error.requestId : undefined}
    >
      <p>
        {zoneProblem(error) ?? locationProblem(error) ?? problemText(error)}
      </p>
    </Notice>
  );
}

type Editing = {
  /** Nothing for a new zone. */
  zone?: DeliveryZoneResponse;
  form: ZoneForm;
  touched: boolean;
};

/** A location's delivery zones: the table, the map and "Try an address". */
export function DeliveryZones({ locationId }: { locationId: string }) {
  const queries = useQueryClient();
  const admin = useGetAdminLocation(locationId);
  const list = useListDeliveryZones(locationId);
  const maps = useGetMapsConfig(locationId, { query: { retry: false } });
  const [editing, setEditing] = useState<Editing>();
  const [errors, setErrors] = useState<ZoneErrors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [conflict, setConflict] = useState(false);
  const [done, setDone] = useState<string>();
  const [removing, setRemoving] = useState<DeliveryZoneResponse>();
  const [removeFailure, setRemoveFailure] = useState<unknown>();
  useUnsavedChanges(Boolean(editing?.touched));

  if (admin.isPending || list.isPending)
    return (
      <p role="status" className="text-mut">
        Loading the delivery zones…
      </p>
    );
  if (admin.isError || list.isError)
    return (
      <ProblemNotice
        title="The delivery zones could not be loaded"
        error={admin.error ?? list.error}
        onRetry={() => {
          void admin.refetch();
          void list.refetch();
        }}
      />
    );

  const place = admin.data.data;
  const zones = list.data.data;
  const unit = unitFor(place.address?.countryCode);
  const center = pointOf(place);
  const key = maps.data?.data.browserKey || undefined;
  const mapShown = Boolean(key && center);
  const others = zones.filter((zone) => zone.id !== editing?.zone?.id);

  function open(zone?: DeliveryZoneResponse) {
    setErrors({});
    setFailure(undefined);
    setConflict(false);
    setDone(undefined);
    setEditing({
      zone,
      form: zone ? formOf(zone, unit) : emptyZone,
      touched: false,
    });
  }
  function change(part: Partial<ZoneForm>) {
    setEditing((before) =>
      before
        ? { ...before, form: { ...before.form, ...part }, touched: true }
        : before,
    );
  }
  const refreshed = () =>
    queries.invalidateQueries({
      queryKey: getListDeliveryZonesQueryKey(locationId),
    });

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!editing) return;
    const found = checkZone(editing.form, unit, others);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const request = requestOf(editing.form, unit);
      let saved: { data: DeliveryZoneResponse; headers: Headers };
      if (editing.zone?.id) {
        const id = editing.zone.id;
        let version = versions.get(id);
        if (!version) {
          // No version is known for a zone only read: save it only if it is
          // still as it was when it was opened.
          const now = (await listDeliveryZones(locationId)).data.find(
            (zone) => zone.id === id,
          );
          if (!now || !sameZone(now, editing.zone)) {
            setConflict(true);
            return;
          }
          version = "*";
        }
        saved = await updateDeliveryZone(locationId, id, request, {
          "If-Match": version,
        });
      } else saved = await createDeliveryZone(locationId, request);
      const tag = etagOf(saved);
      if (saved.data.id && tag) versions.set(saved.data.id, tag);
      setConflict(false);
      setDone(`${saved.data.name ?? "The zone"} is saved.`);
      setEditing(undefined);
      await refreshed();
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      else setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  /** The newest copy of the zone being changed; what was typed stays. */
  async function loadNewer() {
    if (!editing?.zone?.id) return;
    const id = editing.zone.id;
    setBusy(true);
    try {
      const now = (await listDeliveryZones(locationId)).data.find(
        (zone) => zone.id === id,
      );
      versions.delete(id);
      if (!now) {
        setEditing(undefined);
        setDone(undefined);
        setFailure(
          new Error("This zone was removed while you were changing it."),
        );
      } else setEditing({ ...editing, zone: now });
      setConflict(false);
      await refreshed();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  async function remove(zone: DeliveryZoneResponse) {
    setBusy(true);
    setRemoveFailure(undefined);
    try {
      await deleteDeliveryZone(locationId, zone.id ?? "");
      versions.delete(zone.id ?? "");
      setRemoving(undefined);
      setDone(`${zone.name ?? "The zone"} is removed.`);
      await refreshed();
    } catch (error) {
      setRemoveFailure(error);
    } finally {
      setBusy(false);
    }
  }

  const columns: Column<DeliveryZoneResponse>[] = [
    {
      id: "zone",
      header: "Zone",
      cell: (zone) => <b>{zone.name}</b>,
    },
    {
      id: "reach",
      header: "Reach",
      cell: (zone) => reachWords(zone, unit),
    },
    {
      id: "fee",
      header: "Fee",
      cell: (zone) => {
        const terms = termsOf(zone, place);
        return (
          <>
            {terms.feeWords}
            {terms.ownFee ? null : (
              <span className="text-mut block text-xs">the location’s</span>
            )}
          </>
        );
      },
    },
    {
      id: "minimum",
      header: "Smallest order",
      cell: (zone) => {
        const terms = termsOf(zone, place);
        return (
          <>
            {terms.minimumWords}
            {terms.ownMinimum ? null : (
              <span className="text-mut block text-xs">the location’s</span>
            )}
          </>
        );
      },
    },
    {
      id: "actions",
      header: "Actions",
      hiddenHeader: true,
      cell: (zone) => (
        <span className="flex justify-end gap-1">
          <Button
            small
            variant="ghost"
            aria-label={`Change ${zone.name}`}
            onClick={() => open(zone)}
          >
            Change
          </Button>
          <Button
            small
            variant="ghost"
            aria-label={`Remove ${zone.name}`}
            onClick={() => {
              setRemoveFailure(undefined);
              setRemoving(zone);
            }}
          >
            Remove
          </Button>
        </span>
      ),
    },
  ];

  const notes = overlapNotes(zones, place);
  const form = editing?.form;
  const shape = form
    ? form.kind === "RADIUS"
      ? { kind: "RADIUS" as const, meters: metersOf(form.distance, unit) }
      : { kind: "AREA" as const, boundary: form.boundary }
    : undefined;

  return (
    <div className="grid gap-[clamp(10px,1.4vw,16px)]">
      {place.acceptsDelivery ? null : (
        <Notice tone="warn" quiet>
          <p>
            Delivery is switched off at {place.name}, so these zones wait until
            it is on.{" "}
            <Link
              href={`/admin/settings?location=${encodeURIComponent(locationId)}`}
              className={linkClass}
            >
              Open the ordering settings
            </Link>
          </p>
        </Notice>
      )}
      {center ? null : (
        <NotPlaced
          place={place}
          onPlaced={(response) =>
            queries.setQueryData(
              getGetAdminLocationQueryKey(locationId),
              response,
            )
          }
        />
      )}

      <Card aria-labelledby="zones-title">
        <CardHead
          id="zones-title"
          title={`Delivery zones · ${place.name ?? ""}`}
          sub="Guests outside every zone can still order pickup."
        >
          {editing ? null : (
            <Button
              small
              variant="outline"
              disabled={zones.length >= MOST_ZONES}
              onClick={() => open()}
            >
              Add a zone
            </Button>
          )}
        </CardHead>
        <div className="grid gap-3 px-4 pb-4">
          {done ? (
            <Notice tone="ok">
              <p>{done}</p>
            </Notice>
          ) : null}
          {failure && !editing ? (
            <Refusal title="Not saved" error={failure} />
          ) : null}
          {zones.length >= MOST_ZONES ? (
            <Notice tone="info" quiet>
              <p>
                This location has {MOST_ZONES} zones, the most it may. Remove
                one to add another.
              </p>
            </Notice>
          ) : null}
          <div
            className={
              mapShown
                ? "grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
                : "grid gap-4"
            }
          >
            {mapShown && key && center ? (
              <ZoneMap
                apiKey={key}
                center={center}
                zones={others}
                shape={shape}
                onMeters={(meters) =>
                  change({ distance: distanceOf(meters, unit) })
                }
                onBoundary={(boundary) => change({ boundary })}
              />
            ) : null}
            <div className="grid min-w-0 gap-3">
              {zones.length === 0 ? (
                <Notice tone={place.acceptsDelivery ? "warn" : "info"} quiet>
                  <p>
                    There are no delivery zones yet, so no address can get
                    delivery. Add one to start delivering.
                  </p>
                </Notice>
              ) : (
                <DataTable
                  label="Delivery zones"
                  columns={columns}
                  rows={zones}
                  rowKey={(zone) => zone.id ?? ""}
                  empty="No delivery zones."
                />
              )}
              {zones.length > 1 ? (
                <div className="text-ink2 grid gap-1 text-sm">
                  <p>{OVERLAP_RULE}</p>
                  {notes.map((note) => (
                    <p key={note} className="text-warntx font-semibold">
                      {note}
                    </p>
                  ))}
                </div>
              ) : null}
              {key ? null : (
                <p className="text-mut text-sm">
                  The map is not set up on this site, so zones are set by
                  distance, with numbers.
                </p>
              )}
            </div>
          </div>

          {editing && form ? (
            <form
              onSubmit={save}
              noValidate
              aria-label={
                editing.zone ? `Change ${editing.zone.name}` : "Add a zone"
              }
              className="border-line bg-soft grid gap-3 rounded-md border p-3"
            >
              <h3 className="text-[15px] font-bold">
                {editing.zone ? `Change ${editing.zone.name}` : "Add a zone"}
              </h3>
              {conflict ? (
                <EditConflict loading={busy} onLoadNewer={loadNewer} />
              ) : null}
              {failure ? <Refusal title="Not saved" error={failure} /> : null}
              <div className="grid items-start gap-3 sm:grid-cols-2">
                <Field label="Name" error={errors.name}>
                  {(field) => (
                    <Input
                      {...field}
                      autoComplete="off"
                      maxLength={100}
                      value={form.name}
                      onChange={(event) => change({ name: event.target.value })}
                    />
                  )}
                </Field>
                <Pick
                  label="Set by"
                  value={form.kind}
                  onChange={(kind) =>
                    change({
                      kind,
                      ...(kind === "AREA" && form.boundary.length < 3 && center
                        ? { boundary: startingArea(center) }
                        : {}),
                    })
                  }
                  options={[
                    { value: "RADIUS", label: "Distance" },
                    {
                      value: "AREA",
                      label: "An area on the map",
                      disabled: !mapShown && form.kind !== "AREA",
                    },
                  ]}
                  error={errors.boundary}
                />
              </div>
              {form.kind === "RADIUS" ? (
                <Field
                  label={`Distance from the location (${unit})`}
                  hint={
                    center
                      ? mapShown
                        ? "As the crow flies. Type it, or drag the circle’s edge on the map."
                        : "As the crow flies."
                      : "As the crow flies. It is measured once the location is on the map."
                  }
                  error={errors.distance}
                  className="max-w-xs"
                >
                  {(field) => (
                    <Input
                      {...field}
                      inputMode="decimal"
                      autoComplete="off"
                      value={form.distance}
                      onChange={(event) =>
                        change({ distance: event.target.value })
                      }
                    />
                  )}
                </Field>
              ) : (
                <div className="grid gap-2 text-sm">
                  <p>
                    {mapShown
                      ? `The area has ${form.boundary.length} corners. Drag a corner to move it, and drag the dot in the middle of an edge to add a corner. No edge may cross another.`
                      : `The area has ${form.boundary.length} corners. Its shape can only be changed on the map, which is not available here; its name, fee and smallest order can.`}
                  </p>
                  {mapShown && center ? (
                    <Button
                      small
                      variant="outline"
                      className="justify-self-start"
                      onClick={() => change({ boundary: startingArea(center) })}
                    >
                      Start the area again
                    </Button>
                  ) : null}
                </div>
              )}
              <div className="grid items-start gap-3 sm:grid-cols-2">
                <Field
                  label={`Delivery fee (${place.currency ?? "USD"})`}
                  hint={`Leave empty to use the location’s, ${termsOf({}, place).feeWords}.`}
                  error={errors.fee}
                >
                  {(field) => (
                    <Input
                      {...field}
                      inputMode="decimal"
                      autoComplete="off"
                      value={form.fee}
                      onChange={(event) => change({ fee: event.target.value })}
                    />
                  )}
                </Field>
                <Field
                  label={`Smallest order (${place.currency ?? "USD"})`}
                  hint={`Leave empty to use the location’s, ${termsOf({}, place).minimumWords}.`}
                  error={errors.minimum}
                >
                  {(field) => (
                    <Input
                      {...field}
                      inputMode="decimal"
                      autoComplete="off"
                      value={form.minimum}
                      onChange={(event) =>
                        change({ minimum: event.target.value })
                      }
                    />
                  )}
                </Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="dark" busy={busy}>
                  {busy ? "Saving…" : "Save the zone"}
                </Button>
                <Button variant="ghost" onClick={() => setEditing(undefined)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      </Card>

      <TryAddress place={place} />

      <ConfirmDialog
        open={removing !== undefined}
        title={`Remove ${removing?.name ?? "this zone"}?`}
        action="Remove the zone"
        busyAction="Removing…"
        busy={busy}
        error={removeFailure}
        errorTitle="Not removed"
        onConfirm={() => removing && void remove(removing)}
        onClose={() => setRemoving(undefined)}
      >
        <p>
          Guests there can no longer order delivery, unless another zone covers
          them. Orders already placed are not changed.
        </p>
      </ConfirmDialog>
    </div>
  );
}

/** A location with no point on the map: offer to place it from its address. */
function NotPlaced({
  place,
  onPlaced,
}: {
  place: AdminLocation;
  onPlaced: (response: Awaited<ReturnType<typeof geocodeLocation>>) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  return (
    <Notice tone="warn" quiet title={`${place.name} is not on the map yet`}>
      <p>
        Distances are measured from the location, so a zone set by distance
        covers nobody until it is placed.
      </p>
      {failure ? (
        <p role="alert" className="mt-1 font-semibold">
          {locationProblem(failure) ?? problemText(failure)}
        </p>
      ) : null}
      <Button
        small
        className="mt-2"
        busy={busy}
        onClick={async () => {
          setBusy(true);
          setFailure(undefined);
          try {
            onPlaced(await geocodeLocation(place.id ?? ""));
          } catch (error) {
            setFailure(error);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Looking up the address…" : "Place it from its address"}
      </Button>
    </Notice>
  );
}

/** Shows the zone, fee and smallest order a guest at an address would get. */
function TryAddress({ place }: { place: AdminLocation }) {
  const [address, setAddress] = useState({
    line1: "",
    city: place.address?.city ?? "",
    region: place.address?.region ?? "",
    postalCode: "",
  });
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [answer, setAnswer] = useState<DeliveryCheckResponse>();
  const words = answer ? checkWords(answer) : undefined;

  async function check(event: React.FormEvent) {
    event.preventDefault();
    const complete = Object.values(address).every((part) => part.trim());
    setMissing(!complete);
    if (!complete) return;
    setBusy(true);
    setFailure(undefined);
    setAnswer(undefined);
    try {
      const response = await checkDelivery(
        place.id ?? "",
        {
          address: {
            line1: address.line1.trim(),
            city: address.city.trim(),
            region: address.region.trim(),
            postalCode: address.postalCode.trim(),
            countryCode: place.address?.countryCode ?? "US",
          },
          // The website's own question, so asked as its guests ask it. The
          // backend does not take it from an operator.
        },
        { asGuest: true },
      );
      setAnswer(response.data);
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }
  const part = (name: keyof typeof address, label: string) => (
    <Field label={label}>
      {(field) => (
        <Input
          {...field}
          autoComplete="off"
          value={address[name]}
          onChange={(event) =>
            setAddress({ ...address, [name]: event.target.value })
          }
        />
      )}
    </Field>
  );

  return (
    <Card aria-labelledby="try-title">
      <CardHead
        id="try-title"
        title="Try an address"
        sub="See what a guest at an address would get, with the zones as they are saved."
      />
      <form onSubmit={check} noValidate className="grid gap-3 px-4 pb-4">
        <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {part("line1", "Street address")}
          {part("city", "City")}
          {part("region", "State or region")}
          {part("postalCode", "Postal code")}
        </div>
        {missing ? (
          <p role="alert" className="text-badtx text-sm font-semibold">
            Enter the whole address.
          </p>
        ) : null}
        <Button
          type="submit"
          variant="outline"
          className="justify-self-start"
          busy={busy}
        >
          {busy ? "Checking…" : "Check the address"}
        </Button>
        {failure ? <Refusal title="Not checked" error={failure} /> : null}
        {words ? (
          <Notice tone={words.tone} title={words.title}>
            <p>{words.text}</p>
          </Notice>
        ) : null}
      </form>
    </Card>
  );
}

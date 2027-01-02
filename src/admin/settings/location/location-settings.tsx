"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import { archiveLocation } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import { getListLocationsQueryKey } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import type { AdminLocation, LocationSummary } from "@/api/generated/model";
import { Button, buttonClass, linkClass } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { platformName } from "@/lib/platform";
import { useWorksHere } from "../../locations";
import { Details } from "./details";
import { Hours } from "./hours";
import { chargesNoTax } from "./location-rules";
import { Ordering } from "./ordering";
import { Pause } from "./pause";
import { SpecialDays } from "./special-days";
import { useLocation } from "./use-location";

/** The address of a location's settings. */
const settingsOf = (id: string | undefined) =>
  `/admin/settings?location=${encodeURIComponent(id ?? "")}`;

/**
 * One location's hours, special days, pause, details and ordering settings,
 * with the person's other locations a press away.
 */
export function LocationSettings({
  locationId,
  locations,
  owner,
  uploadOrigin,
}: {
  locationId: string;
  /** Every location this person may pick. */
  locations: readonly LocationSummary[];
  owner: boolean;
  uploadOrigin: string;
}) {
  const worksHere = useWorksHere();
  const { admin, place, shared } = useLocation(locationId);

  return (
    <div className="grid gap-[clamp(10px,1.4vw,16px)]">
      <nav aria-label="Locations" className="flex flex-wrap gap-2">
        {locations.map((location) => (
          <Link
            key={location.id}
            href={settingsOf(location.id)}
            aria-current={location.id === locationId ? "page" : undefined}
            className={buttonClass(
              location.id === locationId ? "dark" : "outline",
            )}
          >
            {location.name}
          </Link>
        ))}
        {owner ? (
          <Link
            href="/admin/settings/locations/new"
            className={buttonClass("ghost")}
          >
            Create location
          </Link>
        ) : null}
      </nav>

      {admin.isPending ? (
        <p role="status" className="text-mut">
          Loading location…
        </p>
      ) : admin.isError || !place ? (
        <ProblemNotice
          title="Location could not be loaded"
          error={admin.error}
          onRetry={() => void admin.refetch()}
        />
      ) : (
        <>
          {(place.weeklyHours ?? []).length === 0 ? (
            <Notice tone="warn" quiet>
              <p>Set business hours to start taking orders.</p>
            </Notice>
          ) : null}
          {chargesNoTax(place) ? (
            <Notice tone="warn" quiet>
              <p>
                No sales tax is charged at this location.{" "}
                <Link
                  href={`${settingsOf(place.id)}&tab=fees`}
                  className={linkClass}
                >
                  {owner ? "Set tax rate" : "View tax rate"}
                </Link>
              </p>
            </Notice>
          ) : null}
          <Hours
            key={`hours-${locationId}`}
            place={place}
            others={locations.filter((one) => one.id !== locationId)}
            shared={shared}
          />
          <div className="grid items-start gap-[clamp(10px,1.4vw,16px)] lg:grid-cols-2">
            <SpecialDays key={`days-${locationId}`} place={place} />
            <Pause
              key={`pause-${locationId}`}
              place={place}
              summary={locations.find((one) => one.id === locationId)}
              shared={shared}
            />
          </div>
          <Ordering
            key={`ordering-${locationId}`}
            place={place}
            shared={shared}
          />
          <Details
            key={`details-${locationId}`}
            place={place}
            shared={shared}
            uploadOrigin={uploadOrigin}
          />
          {owner && worksHere ? (
            <Archive
              place={place}
              etag={shared.etag}
              last={locations.length <= 1}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

/** Only an owner archives a location, and is told what stops. */
function Archive({
  place,
  etag,
  last,
}: {
  place: AdminLocation;
  etag: string | undefined;
  /** It is the restaurant's only location. */
  last: boolean;
}) {
  const router = useRouter();
  const queries = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();

  async function archive() {
    setBusy(true);
    setFailure(undefined);
    try {
      await archiveLocation(place.id ?? "", ifMatch(etag));
      await queries.invalidateQueries({
        queryKey: getListLocationsQueryKey().slice(0, 1),
      });
      router.push("/admin/settings");
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card aria-labelledby="archive-title">
      <CardHead id="archive-title" title="Deactivate location" />
      <div className="grid gap-3 px-4 pb-4">
        <p className="text-ink2 text-sm">
          Removes it from your site. Use this when a location closes
          permanently.
        </p>
        <Button
          variant="danger"
          className="justify-self-start"
          onClick={() => {
            setFailure(undefined);
            setAsking(true);
          }}
        >
          Deactivate {place.name}
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        title={`Deactivate ${place.name ?? "this location"}?`}
        action="Deactivate location"
        busyAction="Deactivating…"
        busy={busy}
        error={failure}
        errorTitle="Not deactivated"
        onConfirm={() => void archive()}
        onClose={() => setAsking(false)}
      >
        <ul className="m-0 grid list-disc gap-1 pl-5">
          <li>Guests can’t see it or order from it.</li>
          <li>Links to it stop working.</li>
          {last ? (
            <li>
              It’s your only location, so your site will stop taking orders.
            </li>
          ) : null}
        </ul>
        <p className="mt-2">
          To reactivate it, contact {platformName} support.
        </p>
      </ConfirmDialog>
    </Card>
  );
}

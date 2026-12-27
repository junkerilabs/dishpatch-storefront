"use client";

import {
  APILoadingStatus,
  APIProvider,
  Circle,
  Map as GoogleMap,
  Marker,
  Polygon,
  useApiLoadingStatus,
} from "@vis.gl/react-google-maps";
import type { DeliveryZoneResponse } from "@/api/generated/model";
import { Notice } from "@/components/admin/notice";
import { type Point, zoomFor } from "./zone-rules";

// The map is Google's own, through its React package: the location's pin,
// each zone as Google's circle or polygon, and the zone being set as one of
// those with Google's own handles to drag. Nothing here draws.

const spot = (point: Point) => ({ lat: point.latitude, lng: point.longitude });
const resting = {
  strokeColor: "#1d4ed8",
  strokeOpacity: 0.7,
  strokeWeight: 1.5,
  fillColor: "#1d4ed8",
  fillOpacity: 0.1,
  clickable: false,
};
const active = {
  strokeColor: "#b4530a",
  strokeOpacity: 1,
  strokeWeight: 2,
  fillColor: "#b4530a",
  fillOpacity: 0.16,
};

export type Shape =
  | { kind: "RADIUS"; meters: number | undefined }
  | { kind: "AREA"; boundary: Point[] };

export function ZoneMap({
  apiKey,
  center,
  zones,
  shape,
  onMeters,
  onBoundary,
}: {
  apiKey: string;
  /** Where the location is. */
  center: Point;
  /** The saved zones to show, without the one being changed. */
  zones: readonly DeliveryZoneResponse[];
  /** The zone being set, if any. */
  shape: Shape | undefined;
  onMeters: (meters: number) => void;
  onBoundary: (boundary: Point[]) => void;
}) {
  const widest = Math.max(
    2000,
    ...zones.map((zone) => zone.radiusMeters ?? 0),
    shape?.kind === "RADIUS" ? (shape.meters ?? 0) : 0,
  );
  return (
    <APIProvider apiKey={apiKey}>
      <Status />
      <div
        role="application"
        aria-label="Map of the delivery zones"
        className="border-line h-[340px] overflow-hidden rounded-md border"
      >
        <GoogleMap
          defaultCenter={spot(center)}
          defaultZoom={zoomFor(widest)}
          gestureHandling="cooperative"
          disableDefaultUI
          zoomControl
        >
          <Marker position={spot(center)} title="The location" />
          {zones.map((zone) =>
            zone.kind === "RADIUS" && zone.radiusMeters ? (
              <Circle
                key={zone.id}
                center={spot(center)}
                radius={zone.radiusMeters}
                {...resting}
              />
            ) : zone.kind === "AREA" && zone.boundary ? (
              <Polygon
                key={zone.id}
                paths={zone.boundary.map((corner) => ({
                  lat: Number(corner.latitude),
                  lng: Number(corner.longitude),
                }))}
                {...resting}
              />
            ) : null,
          )}
          {shape?.kind === "RADIUS" && shape.meters ? (
            <Circle
              center={spot(center)}
              radius={shape.meters}
              editable
              draggable={false}
              onRadiusChanged={(radius) => onMeters(Math.round(radius))}
              {...active}
            />
          ) : null}
          {shape?.kind === "AREA" && shape.boundary.length >= 3 ? (
            <Polygon
              paths={shape.boundary.map(spot)}
              editable
              draggable
              onPathsChanged={(paths) =>
                onBoundary(
                  (paths[0] ?? []).map((corner) => ({
                    latitude: Math.round(corner.lat() * 1e6) / 1e6,
                    longitude: Math.round(corner.lng() * 1e6) / 1e6,
                  })),
                )
              }
              {...active}
            />
          ) : null}
        </GoogleMap>
      </div>
    </APIProvider>
  );
}

/** Says so when Google's map does not load. The table works without it. */
function Status() {
  const status = useApiLoadingStatus();
  if (
    status !== APILoadingStatus.FAILED &&
    status !== APILoadingStatus.AUTH_FAILURE
  )
    return null;
  return (
    <Notice tone="warn" title="The map could not be loaded">
      <p>
        Zones by distance can still be set with numbers. An area needs the map.
      </p>
    </Notice>
  );
}

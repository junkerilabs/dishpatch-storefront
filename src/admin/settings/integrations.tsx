"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Button, linkClass } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { platformName } from "@/lib/platform";
import { useScreenLocation } from "../locations";
import { deviceKinds } from "./kitchen/kitchen-rules";
import { PairDevice } from "./kitchen/pair-device";

/**
 * The link to another till (KAN-433). Few restaurants need it and nothing in
 * the data says which, so no menu leads here: support gives the address. Once
 * connected, it is in the list of devices.
 */
export function Integrations() {
  const { locationId, location, ready } = useScreenLocation();
  const [adding, setAdding] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  return (
    <PageMain>
      <PageHeader
        title="Integrations"
        sub={ready ? (location?.name ?? "No locations yet.") : "Loading…"}
      />
      {locationId ? (
        <div className="grid max-w-[640px] gap-4">
          <Card aria-label="Integrations">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
              <div>
                <b className="block">{deviceKinds.TILL_LINK}</b>
                <span className="text-mut text-sm">
                  Sends orders between your other POS and {platformName}.
                </span>
              </div>
              <Button ref={button} onClick={() => setAdding(true)}>
                Create device code
              </Button>
            </div>
          </Card>
          <p className="text-sm">
            <Link
              href={`/admin/settings?location=${locationId}&tab=devices`}
              className={linkClass}
            >
              View devices
            </Link>
          </p>
        </div>
      ) : null}
      {adding && locationId ? (
        <PairDevice
          locationId={locationId}
          timeZone={location?.timeZone}
          kinds={["TILL_LINK"]}
          finalFocus={button}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </PageMain>
  );
}

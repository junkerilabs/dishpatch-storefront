"use client";

import Link from "next/link";
import { useSession } from "@/api/session";
import { linkClass } from "@/components/admin/button";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Tab, TabList, TabPanel, Tabs } from "@/components/admin/tabs";
import { useMyLocations, useScreenLocation } from "../locations";
import { atLeast, operatorOf } from "../permissions";
import { Team } from "../team/team";
import { useListParams } from "../use-list-params";
import { DeliveryZones } from "./delivery/delivery-zones";
import { EmailSources } from "./email-sources";
import { FeesAndTax } from "./fees";
import { Devices } from "./kitchen/devices";
import { Stations } from "./kitchen/stations";
import { TakeOffApproval } from "./kitchen/take-off-approval";
import { LocationSettings } from "./location/location-settings";
import { MailAccount } from "./mail-account";
import { OrderEmails } from "./order-emails";
import { Plan } from "./plan";
import { Printers } from "./printers/printers";
import { Security } from "./security";
import { chosenTab, settingsTabsFor } from "./settings-rules";
import { Tables } from "./tables/tables";
import { WaysToPay } from "./tenders/ways-to-pay";

/**
 * A location's settings, one part at a time. The part is in the address
 * (`?tab=`), beside the location, so a link opens the same view.
 */
export function SettingsScreen({
  uploadOrigin = "",
}: {
  /** The picture storage this site may send photos to, or "" for none. */
  uploadOrigin?: string;
}) {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const owner = atLeast(profile, "OWNER");
  const { params, go } = useListParams({ filters: ["tab"] });
  const { locationId, location, ready } = useScreenLocation();
  const { locations } = useMyLocations(profile);
  const tabs = settingsTabsFor(profile);
  const tab = chosenTab(tabs, params.filters.tab);

  return (
    <PageMain>
      <PageHeader
        title="Settings"
        sub={ready ? (location?.name ?? "No location") : "Loading…"}
      />
      {!tab ? null : (
        <Tabs
          value={tab.id}
          onValueChange={(value) =>
            go({
              filters: { tab: value === tabs[0]?.id ? "" : String(value) },
            })
          }
        >
          {/* Set a little closer, so all of them fit beside the sidebar. */}
          <TabList aria-label="Settings" className="gap-0">
            {tabs.map((one) => (
              <Tab key={one.id} value={one.id} className="px-2.5">
                {one.label}
              </Tab>
            ))}
          </TabList>
          <TabPanel value="location">
            {locationId ? (
              <LocationSettings
                locationId={locationId}
                locations={locations}
                owner={owner}
                uploadOrigin={uploadOrigin}
              />
            ) : (
              <NoLocation ready={ready} owner={owner} />
            )}
          </TabPanel>
          <TabPanel value="delivery">
            {locationId ? (
              <DeliveryZones key={locationId} locationId={locationId} />
            ) : (
              <NoLocation ready={ready} />
            )}
          </TabPanel>
          <TabPanel value="printers">
            {locationId ? (
              <Printers
                key={locationId}
                locationId={locationId}
                locationName={location?.name ?? "this location"}
              />
            ) : (
              <NoLocation ready={ready} />
            )}
          </TabPanel>
          <TabPanel value="stations">
            {locationId ? (
              <Stations
                key={locationId}
                locationId={locationId}
                locationName={location?.name ?? "this location"}
              />
            ) : (
              <NoLocation ready={ready} />
            )}
          </TabPanel>
          <TabPanel value="devices">
            {locationId ? (
              <div key={locationId} className="grid gap-4">
                <Devices
                  locationId={locationId}
                  locationName={location?.name ?? "this location"}
                  timeZone={location?.timeZone}
                />
                {owner ? <TakeOffApproval locationId={locationId} /> : null}
              </div>
            ) : (
              <NoLocation ready={ready} />
            )}
          </TabPanel>
          <TabPanel value="tables">
            {locationId ? (
              <Tables
                key={locationId}
                locationId={locationId}
                locationName={location?.name ?? "this location"}
              />
            ) : (
              <NoLocation ready={ready} />
            )}
          </TabPanel>
          <TabPanel value="ways-to-pay">
            {locationId ? (
              <WaysToPay
                key={locationId}
                locationId={locationId}
                locationName={location?.name ?? "this location"}
              />
            ) : (
              <NoLocation ready={ready} />
            )}
          </TabPanel>
          <TabPanel value="emails">
            {locationId ? (
              <div className="grid gap-4">
                <OrderEmails
                  key={locationId}
                  locationId={locationId}
                  locationName={location?.name ?? "this location"}
                />
                {/* The kitchen's setup is closed to operators, and so is this. */}
                {operatorOf(profile) ? null : (
                  <EmailSources
                    key={`sources-${locationId}`}
                    locationId={locationId}
                    locationName={location?.name ?? "this location"}
                    timeZone={location?.timeZone}
                  />
                )}
                {/* The backend shows it to owners only, never to operators. */}
                {owner && !operatorOf(profile) ? <MailAccount /> : null}
              </div>
            ) : (
              <NoLocation ready={ready} />
            )}
          </TabPanel>
          <TabPanel value="fees">
            {locationId ? (
              <FeesAndTax
                key={locationId}
                locationId={locationId}
                owner={owner}
              />
            ) : (
              <NoLocation ready={ready} />
            )}
          </TabPanel>
          <TabPanel value="plan">
            <Plan locationId={locationId} owner={owner} />
          </TabPanel>
          <TabPanel value="team">
            <Team me={profile} locationId={params.filters.location} />
          </TabPanel>
          <TabPanel value="security">
            <Security
              owner={owner}
              manager
              locationId={params.filters.location}
            />
          </TabPanel>
        </Tabs>
      )}
    </PageMain>
  );
}

function NoLocation({ ready, owner }: { ready: boolean; owner?: boolean }) {
  if (!ready)
    return (
      <p role="status" className="text-mut">
        Loading…
      </p>
    );
  return (
    <Notice tone="info" quiet>
      <p>There is no location to show settings for.</p>
      {owner ? (
        <p className="mt-1">
          <Link href="/admin/settings/locations/new" className={linkClass}>
            Add a location
          </Link>
        </p>
      ) : null}
    </Notice>
  );
}

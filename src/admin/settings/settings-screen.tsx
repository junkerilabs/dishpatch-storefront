"use client";

import { useSession } from "@/api/session";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Tab, TabList, TabPanel, Tabs } from "@/components/admin/tabs";
import { useScreenLocation } from "../locations";
import { atLeast } from "../permissions";
import { Team } from "../team/team";
import { useListParams } from "../use-list-params";
import { FeesAndTax } from "./fees";
import { OrderEmails } from "./order-emails";
import { Plan } from "./plan";
import { Security } from "./security";
import { chosenTab, settingsTabsFor } from "./settings-rules";

/**
 * A location's settings, one part at a time. The part is in the address
 * (`?tab=`), beside the location, so a link opens the same view.
 */
export function SettingsScreen() {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const owner = atLeast(profile, "OWNER");
  const { params, go } = useListParams({ filters: ["tab"] });
  const { locationId, location, ready } = useScreenLocation();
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
          <TabList aria-label="Settings">
            {tabs.map((one) => (
              <Tab key={one.id} value={one.id}>
                {one.label}
              </Tab>
            ))}
          </TabList>
          <TabPanel value="emails">
            {locationId ? (
              <OrderEmails
                key={locationId}
                locationId={locationId}
                locationName={location?.name ?? "this location"}
              />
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
            <Plan locationId={locationId} />
          </TabPanel>
          <TabPanel value="team">
            <Team me={profile} locationId={params.filters.location} />
          </TabPanel>
          <TabPanel value="security">
            <Security owner={owner} locationId={params.filters.location} />
          </TabPanel>
        </Tabs>
      )}
    </PageMain>
  );
}

function NoLocation({ ready }: { ready: boolean }) {
  if (!ready)
    return (
      <p role="status" className="text-mut">
        Loading…
      </p>
    );
  return (
    <Notice tone="info" quiet>
      <p>There is no location to show settings for.</p>
    </Notice>
  );
}

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { DeliveryZones, forgetVersions } from "./delivery-zones";
import type { Shape } from "./zone-map";
import type { Point } from "./zone-rules";

// Google's map does not run in a test: a stand-in shows what it was given
// and lets a test drag the circle or move a corner.
vi.mock("next/dynamic", () => ({
  default: () =>
    function MapStandIn({
      zones,
      shape,
      onMeters,
      onBoundary,
    }: {
      zones: { name?: string }[];
      shape?: Shape;
      onMeters: (meters: number) => void;
      onBoundary: (boundary: Point[]) => void;
    }) {
      return (
        <div data-testid="map">
          <p>Shown: {zones.map((zone) => zone.name).join(", ")}</p>
          <p>
            Setting:{" "}
            {shape?.kind === "RADIUS"
              ? `circle ${shape.meters ?? "none"}`
              : shape?.kind === "AREA"
                ? `area ${shape.boundary.length}`
                : "nothing"}
          </p>
          <button type="button" onClick={() => onMeters(4828)}>
            Drag the circle to 3 miles
          </button>
          <button
            type="button"
            onClick={() =>
              onBoundary([
                { latitude: 39.8, longitude: -89.65 },
                { latitude: 39.81, longitude: -89.64 },
                { latitude: 39.79, longitude: -89.63 },
                { latitude: 39.78, longitude: -89.66 },
              ])
            }
          >
            Move the corners
          </button>
        </div>
      );
    },
}));

const refuse = (status: number, code: string) =>
  HttpResponse.json(
    { code, status, title: code },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

type Zone = Record<string, unknown> & { id: string; version: number };
let zones: Zone[];
let place: Record<string, unknown>;
let browserKey: string | undefined;
let sent: { call: string; body?: unknown; version?: string | null }[];
const body = ({ version: _version, ...rest }: Zone) => rest;

beforeEach(() => {
  forgetVersions();
  sent = [];
  browserKey = undefined;
  place = {
    id: "loc-maple",
    name: "Maple Avenue",
    currency: "USD",
    acceptsDelivery: true,
    deliveryFee: "3.99",
    minOrderAmount: "10.00",
    latitude: "39.8017",
    longitude: "-89.6436",
    address: { city: "Springfield", region: "IL", countryCode: "US" },
  };
  zones = [
    {
      id: "zone-a",
      version: 2,
      name: "Zone A",
      kind: "RADIUS",
      radiusMeters: 3219,
      deliveryFee: "3.99",
      minOrderAmount: "15.00",
    },
    {
      id: "zone-b",
      version: 1,
      name: "Zone B",
      kind: "RADIUS",
      radiusMeters: 6437,
    },
  ];
  server.use(
    http.get("*/api/v1/admin/locations/:id", () =>
      HttpResponse.json(place, { headers: { ETag: '"1"' } }),
    ),
    http.get("*/api/v1/admin/locations/:id/maps-config", () =>
      HttpResponse.json(browserKey ? { browserKey } : {}),
    ),
    http.post("*/api/v1/admin/locations/:id/geocode", () => {
      sent.push({ call: "geocode" });
      place = { ...place, latitude: "39.8017", longitude: "-89.6436" };
      return HttpResponse.json(place, { headers: { ETag: '"2"' } });
    }),
    http.get("*/api/v1/admin/locations/:id/delivery-zones", () =>
      HttpResponse.json(zones.map(body)),
    ),
    http.post(
      "*/api/v1/admin/locations/:id/delivery-zones",
      async ({ request }) => {
        const asked = (await request.json()) as Record<string, unknown>;
        sent.push({ call: "add", body: asked });
        if (asked.name === "Crossed")
          return refuse(400, "INVALID_DELIVERY_ZONE");
        const zone = { ...asked, id: "zone-new", version: 1 };
        zones.push(zone);
        return HttpResponse.json(body(zone), {
          status: 201,
          headers: { ETag: '"1"' },
        });
      },
    ),
    http.put(
      "*/api/v1/admin/locations/:id/delivery-zones/:zone",
      async ({ request, params }) => {
        const asked = (await request.json()) as Record<string, unknown>;
        const version = request.headers.get("If-Match");
        sent.push({ call: `change ${params.zone}`, body: asked, version });
        const zone = zones.find((one) => one.id === params.zone);
        if (!zone) return refuse(404, "NOT_FOUND");
        if (version !== "*" && version !== `"${zone.version}"`)
          return refuse(412, "STALE_VERSION");
        const next = { ...asked, id: zone.id, version: zone.version + 1 };
        zones = zones.map((one) => (one.id === zone.id ? next : one));
        return HttpResponse.json(body(next), {
          headers: { ETag: `"${next.version}"` },
        });
      },
    ),
    http.delete(
      "*/api/v1/admin/locations/:id/delivery-zones/:zone",
      ({ params }) => {
        sent.push({ call: `remove ${params.zone}` });
        zones = zones.filter((one) => one.id !== params.zone);
        return new HttpResponse(null, { status: 204 });
      },
    ),
    http.post("*/api/v1/locations/:id/delivery-check", async ({ request }) => {
      const asked = (await request.json()) as {
        address: { postalCode: string };
      };
      sent.push({ call: "check", body: asked });
      if (asked.address.postalCode === "00000")
        return refuse(422, "ADDRESS_NOT_FOUND");
      return HttpResponse.json(
        asked.address.postalCode === "99999"
          ? { deliverable: false, reason: "OUTSIDE_DELIVERY_ZONES" }
          : {
              deliverable: true,
              zone: { id: "zone-a", name: "Zone A" },
              deliveryFee: { amount: "3.99", currency: "USD" },
              minOrderAmount: { amount: "15.00", currency: "USD" },
            },
      );
    }),
  );
});

const show = () =>
  render(
    <Providers>
      <DeliveryZones locationId="loc-maple" />
    </Providers>,
  );
const table = () => screen.findByRole("table", { name: "Delivery zones" });

describe("without a map", () => {
  it("lists the zones with what each charges, and the rule for overlaps", async () => {
    show();
    const rows = within(await table()).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("Zone A");
    expect(rows[1]).toHaveTextContent("Up to 2 miles");
    expect(rows[1]).toHaveTextContent("$3.99");
    expect(rows[1]).toHaveTextContent("$15.00");
    // Zone B has no fee or smallest order of its own.
    expect(rows[2]).toHaveTextContent("Up to 4 miles");
    expect(rows[2]).toHaveTextContent("$3.99the location’s");
    expect(rows[2]).toHaveTextContent("$10.00the location’s");
    expect(
      screen.getByText(/a guest gets the one with the lowest delivery fee/),
    ).toBeVisible();
    expect(
      screen.getByText(/The map is not set up on this site/),
    ).toBeVisible();
    expect(screen.queryByTestId("map")).not.toBeInTheDocument();
  });

  it("adds a zone by distance, with numbers only", async () => {
    const user = userEvent.setup();
    show();
    await table();
    await user.click(screen.getByRole("button", { name: "Add a zone" }));
    const form = screen.getByRole("form", { name: "Add a zone" });
    // An area cannot be drawn without the map.
    expect(within(form).getByLabelText("An area on the map")).toBeDisabled();
    await user.click(
      within(form).getByRole("button", { name: "Save the zone" }),
    );
    expect(
      within(form).getByText("Give the zone a name, such as Zone A."),
    ).toBeVisible();
    expect(sent).toEqual([]);
    await user.type(within(form).getByLabelText("Name"), "Zone C");
    await user.type(
      within(form).getByLabelText("Distance from the location (miles)"),
      "6",
    );
    await user.type(within(form).getByLabelText("Delivery fee (USD)"), "7.5");
    await user.click(
      within(form).getByRole("button", { name: "Save the zone" }),
    );
    expect(await screen.findByText("Zone C is saved.")).toBeVisible();
    expect(sent).toEqual([
      {
        call: "add",
        body: {
          name: "Zone C",
          kind: "RADIUS",
          radiusMeters: 9656,
          deliveryFee: "7.5",
        },
      },
    ]);
    expect(await screen.findByText("Up to 6 miles")).toBeVisible();
  });

  it("says when a wider zone undercuts a narrower one", async () => {
    const user = userEvent.setup();
    show();
    await table();
    await user.click(screen.getByRole("button", { name: "Change Zone B" }));
    const form = screen.getByRole("form", { name: "Change Zone B" });
    await user.type(within(form).getByLabelText("Delivery fee (USD)"), "1");
    await user.click(
      within(form).getByRole("button", { name: "Save the zone" }),
    );
    expect(
      await screen.findByText(
        /Zone B reaches further than Zone A and costs less, so guests inside Zone A pay Zone B’s \$1\.00/,
      ),
    ).toBeVisible();
    // The zone was only read, so it is checked for changes and then saved.
    expect(sent).toEqual([
      {
        call: "change zone-b",
        version: "*",
        body: {
          name: "Zone B",
          kind: "RADIUS",
          radiusMeters: 6437,
          deliveryFee: "1",
        },
      },
    ]);
  });

  it("does not write over a zone someone else changed", async () => {
    const user = userEvent.setup();
    show();
    await table();
    await user.click(screen.getByRole("button", { name: "Change Zone A" }));
    const form = screen.getByRole("form", { name: "Change Zone A" });
    const fee = within(form).getByLabelText("Delivery fee (USD)");
    await user.clear(fee);
    await user.type(fee, "4.50");
    zones = zones.map((zone) =>
      zone.id === "zone-a"
        ? { ...zone, minOrderAmount: "20.00", version: 3 }
        : zone,
    );
    await user.click(
      within(form).getByRole("button", { name: "Save the zone" }),
    );
    expect(
      await within(form).findByText("Someone else changed this"),
    ).toBeVisible();
    expect(sent).toEqual([]);
    expect(fee).toHaveValue("4.50");
    await user.click(
      within(form).getByRole("button", { name: "Load the newer version" }),
    );
    await waitFor(() =>
      expect(
        within(form).queryByText("Someone else changed this"),
      ).not.toBeInTheDocument(),
    );
    await user.click(
      within(form).getByRole("button", { name: "Save the zone" }),
    );
    expect(await screen.findByText("Zone A is saved.")).toBeVisible();
    expect(sent[0]).toMatchObject({ call: "change zone-a", version: "*" });
  });

  it("removes a zone after asking", async () => {
    const user = userEvent.setup();
    show();
    await table();
    await user.click(screen.getByRole("button", { name: "Remove Zone B" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(/can no longer order delivery/),
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole("button", { name: "Remove the zone" }),
    );
    expect(await screen.findByText("Zone B is removed.")).toBeVisible();
    expect(sent).toEqual([{ call: "remove zone-b" }]);
  });

  it("offers to place a location that is not on the map", async () => {
    const user = userEvent.setup();
    place = { ...place, latitude: undefined, longitude: undefined };
    show();
    expect(
      await screen.findByText("Maple Avenue is not on the map yet"),
    ).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: "Place it from its address" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByText("Maple Avenue is not on the map yet"),
      ).not.toBeInTheDocument(),
    );
    expect(sent).toEqual([{ call: "geocode" }]);
  });

  it("says what follows from no zones, and from delivery being off", async () => {
    zones = [];
    place = { ...place, acceptsDelivery: false };
    show();
    expect(
      await screen.findByText(/no address can get delivery/),
    ).toBeVisible();
    expect(
      screen.getByText(/Delivery is switched off at Maple Avenue/),
    ).toBeVisible();
  });
});

describe("try an address", () => {
  it("shows the zone, fee and smallest order a guest would get", async () => {
    const user = userEvent.setup();
    show();
    const card = await screen.findByRole("region", { name: "Try an address" });
    await user.click(
      within(card).getByRole("button", { name: "Check the address" }),
    );
    expect(within(card).getByText("Enter the whole address.")).toBeVisible();
    await user.type(within(card).getByLabelText("Street address"), "9 Oak St");
    await user.type(within(card).getByLabelText("Postal code"), "62701");
    await user.click(
      within(card).getByRole("button", { name: "Check the address" }),
    );
    expect(
      await within(card).findByText(
        "A guest at this address pays a $3.99 delivery fee, with a smallest order of $15.00.",
      ),
    ).toBeVisible();
    expect(within(card).getByText("Zone A")).toBeVisible();
    expect(sent[0]).toEqual({
      call: "check",
      body: {
        address: {
          line1: "9 Oak St",
          city: "Springfield",
          region: "IL",
          postalCode: "62701",
          countryCode: "US",
        },
      },
    });
  });

  it("says when an address is outside every zone, or not found", async () => {
    const user = userEvent.setup();
    show();
    const card = await screen.findByRole("region", { name: "Try an address" });
    await user.type(within(card).getByLabelText("Street address"), "1 Far Rd");
    const code = within(card).getByLabelText("Postal code");
    await user.type(code, "99999");
    await user.click(
      within(card).getByRole("button", { name: "Check the address" }),
    );
    expect(await within(card).findByText("Outside every zone")).toBeVisible();
    await user.clear(code);
    await user.type(code, "00000");
    await user.click(
      within(card).getByRole("button", { name: "Check the address" }),
    );
    expect(
      await within(card).findByText(/The map did not find this address/),
    ).toBeVisible();
  });
});

describe("with the map", () => {
  beforeEach(() => {
    browserKey = "test-key";
  });

  it("shows the saved zones and sets a distance by dragging the circle", async () => {
    const user = userEvent.setup();
    show();
    const map = await screen.findByTestId("map");
    expect(within(map).getByText("Shown: Zone A, Zone B")).toBeVisible();
    expect(within(map).getByText("Setting: nothing")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Change Zone A" }));
    // The zone being changed is drawn as the one to drag, not twice.
    expect(within(map).getByText("Shown: Zone B")).toBeVisible();
    expect(within(map).getByText("Setting: circle 3219")).toBeVisible();
    await user.click(
      within(map).getByRole("button", { name: "Drag the circle to 3 miles" }),
    );
    const form = screen.getByRole("form", { name: "Change Zone A" });
    expect(
      within(form).getByLabelText("Distance from the location (miles)"),
    ).toHaveValue("3");
    await user.click(
      within(form).getByRole("button", { name: "Save the zone" }),
    );
    expect(await screen.findByText("Zone A is saved.")).toBeVisible();
    expect(sent[0]).toMatchObject({ body: { radiusMeters: 4828 } });
  });

  it("draws an area from a starting shape and saves its corners", async () => {
    const user = userEvent.setup();
    show();
    const map = await screen.findByTestId("map");
    await user.click(screen.getByRole("button", { name: "Add a zone" }));
    const form = screen.getByRole("form", { name: "Add a zone" });
    await user.type(within(form).getByLabelText("Name"), "Old town");
    await user.click(within(form).getByLabelText("An area on the map"));
    expect(within(map).getByText("Setting: area 6")).toBeVisible();
    expect(within(form).getByText(/The area has 6 corners/)).toBeVisible();
    await user.click(
      within(map).getByRole("button", { name: "Move the corners" }),
    );
    expect(within(form).getByText(/The area has 4 corners/)).toBeVisible();
    await user.click(
      within(form).getByRole("button", { name: "Save the zone" }),
    );
    expect(await screen.findByText("Old town is saved.")).toBeVisible();
    expect(sent[0]).toEqual({
      call: "add",
      body: {
        name: "Old town",
        kind: "AREA",
        boundary: [
          { latitude: 39.8, longitude: -89.65 },
          { latitude: 39.81, longitude: -89.64 },
          { latitude: 39.79, longitude: -89.63 },
          { latitude: 39.78, longitude: -89.66 },
        ],
      },
    });
    expect(await screen.findByText("A drawn area")).toBeVisible();
  });

  it("says in plain words when the backend refuses an area whose edges cross", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByTestId("map");
    await user.click(screen.getByRole("button", { name: "Add a zone" }));
    const form = screen.getByRole("form", { name: "Add a zone" });
    await user.type(within(form).getByLabelText("Name"), "Crossed");
    await user.click(within(form).getByLabelText("An area on the map"));
    await user.click(
      within(form).getByRole("button", { name: "Save the zone" }),
    );
    expect(
      await within(form).findByText(/The area’s edges cross/),
    ).toBeVisible();
  });
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LocationSummary } from "@/api/generated/model";
import { planKey } from "@/storefront/ordering/order-plan";
import { offering, searchLocations } from "./locate-rules";
import { LocationPicker } from "./location-picker";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const locations: LocationSummary[] = [
  {
    id: id(1),
    name: "Maple Avenue",
    acceptsPickup: true,
    acceptsDelivery: false,
    address: {
      line1: "214 Alder Street",
      city: "Springfield",
      region: "IL",
      postalCode: "62701",
    },
  },
  {
    id: id(2),
    name: "Eastgate",
    acceptsPickup: true,
    acceptsDelivery: true,
    address: {
      line1: "58 Kingsway",
      city: "São Carlos",
      region: "IL",
      postalCode: "62629",
    },
  },
];

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("searching the restaurant's locations", () => {
  const names = (typed: string) =>
    searchLocations(locations, typed).map((one) => one.name);

  it("finds a location by city, postal code, street or name", () => {
    expect(names("springfield")).toEqual(["Maple Avenue"]);
    expect(names("62629")).toEqual(["Eastgate"]);
    expect(names("kingsway")).toEqual(["Eastgate"]);
    expect(names("maple")).toEqual(["Maple Avenue"]);
    expect(names("IL")).toEqual(["Maple Avenue", "Eastgate"]);
  });

  it("needs every word, and reads accents and capitals alike", () => {
    expect(names("Sao  carlos, il")).toEqual(["Eastgate"]);
    expect(names("springfield 62629")).toEqual([]);
    expect(names("  ")).toHaveLength(2);
  });

  it("knows which locations hand over and which deliver", () => {
    expect(offering(locations, "PICKUP")).toHaveLength(2);
    expect(offering(locations, "DELIVERY").map((one) => one.name)).toEqual([
      "Eastgate",
    ]);
  });
});

describe("the location picker", () => {
  const show = (list = locations) =>
    render(
      <LocationPicker
        restaurant="Namche Kitchen"
        locations={list}
        currentId={id(1)}
        now="2026-03-14T18:00:00Z"
      />,
    );

  it("narrows the list as the guest types, and says when nothing matches", async () => {
    const user = userEvent.setup();
    show();
    const find = screen.getByRole("searchbox", {
      name: "Find the nearest Namche Kitchen",
    });
    expect(screen.getByText("2 Namche Kitchen locations")).toBeVisible();
    await user.type(find, "62629");
    expect(
      screen.getAllByRole("radio", { name: /Eastgate|Maple/ }),
    ).toHaveLength(1);
    expect(screen.getByText("1 Namche Kitchen location")).toBeVisible();
    await user.clear(find);
    await user.type(find, "nowhere");
    expect(
      screen.getByText("No location matches that. Try a city or a ZIP code."),
    ).toBeVisible();
  });

  it("for delivery, lists only locations that deliver and plans a delivery there", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("radio", { name: "Delivery" }));
    expect(screen.queryByRole("radio", { name: /Maple Avenue/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /Eastgate/ })).toBeChecked();
    await user.click(
      screen.getByRole("button", { name: "Order from Eastgate" }),
    );
    expect(JSON.parse(sessionStorage.getItem(planKey(id(2))) ?? "{}")).toEqual({
      fulfillment: "DELIVERY",
    });
    expect(assign).toHaveBeenCalledWith("/menu");
  });

  it("has no pickup or delivery switch where no location delivers", () => {
    show(locations.map((one) => ({ ...one, acceptsDelivery: false })));
    expect(screen.queryByRole("radio", { name: "Delivery" })).toBeNull();
  });
});

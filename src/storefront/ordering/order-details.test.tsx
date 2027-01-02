import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Location } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import type { Session } from "@/api/session";
import { addressFrom } from "./address-suggest";
import { placeKey, readPlace } from "./delivery-place";
import { OrderDetails } from "./order-details";
import { planKey } from "./order-plan";

let session: Session = { status: "signedOut", ended: false };
vi.mock("@/api/session", () => ({ useSession: () => session }));
let query = "order=delivery";
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/menu",
  useSearchParams: () => new URLSearchParams(query),
}));

afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
  replace.mockClear();
  query = "order=delivery";
  session = { status: "signedOut", ended: false };
  delete window.google;
  document.head.querySelector("script[src*='maps.googleapis']")?.remove();
});

const location: Location = {
  id: "loc",
  name: "Maple Avenue",
  timeZone: "America/Chicago",
  acceptsPickup: true,
  acceptsDelivery: true,
  pickupPreparationMinutes: 15,
  deliveryPreparationMinutes: 40,
  address: {
    line1: "214 Alder Street",
    city: "Springfield",
    countryCode: "US",
  },
};
const address = {
  line1: "18 Linden Court",
  city: "Springfield",
  region: "IL",
  postalCode: "62704",
  countryCode: "US",
};
const checks: unknown[] = [];
const inZone = () =>
  server.use(
    http.post("*/api/v1/locations/loc/delivery-check", async ({ request }) => {
      checks.push(await request.json());
      return HttpResponse.json({
        deliverable: true,
        deliveryFee: { amount: "3.99", currency: "USD" },
        minOrderAmount: { amount: "10.00", currency: "USD" },
      });
    }),
  );
afterEach(() => {
  checks.length = 0;
});

const show = (change: Partial<Parameters<typeof OrderDetails>[0]> = {}) => {
  render(
    <OrderDetails
      location={location}
      restaurant="Namche Kitchen"
      manyLocations
      {...change}
    />,
  );
  return userEvent.setup();
};
const typeAddress = async (user: ReturnType<typeof userEvent.setup>) => {
  const dialog = within(await screen.findByRole("dialog"));
  await user.type(dialog.getByLabelText("Street address"), address.line1);
  await user.type(dialog.getByLabelText("City"), address.city);
  await user.type(dialog.getByLabelText("State or region"), address.region);
  await user.type(
    dialog.getByLabelText("ZIP or postal code"),
    address.postalCode,
  );
  await user.click(dialog.getByRole("button", { name: "Check this address" }));
  return dialog;
};
const kept = () => readPlace(sessionStorage.getItem(placeKey("loc")));
const plan = () => JSON.parse(sessionStorage.getItem(planKey("loc")) ?? "{}");

describe("the order details pop-up", () => {
  it("opens from the home page's button on the way the guest pressed", async () => {
    const user = show();
    const dialog = within(
      await screen.findByRole("dialog", { name: "Order details" }),
    );
    expect(dialog.getByRole("radio", { name: "Delivery" })).toBeChecked();
    expect(plan()).toEqual({ fulfillment: "DELIVERY" });
    // The address no longer asks for it, so Back does not open it again.
    expect(replace).toHaveBeenCalledWith("/menu", { scroll: false });
    expect(
      dialog.getByText("Namche Kitchen · Maple Avenue"),
    ).toBeInTheDocument();
    expect(dialog.getByRole("link", { name: "Change" })).toHaveAttribute(
      "href",
      "/locations",
    );
    // The time reads as soon as possible, with the kitchen's own minutes.
    expect(dialog.getByText(/On its way in about 40 minutes/)).toBeVisible();
    await user.click(dialog.getByRole("radio", { name: "Pickup" }));
    expect(dialog.getByText(/Ready in about 15 minutes/)).toBeVisible();
    expect(dialog.queryByLabelText("Street address")).toBeNull();
    expect(dialog.getByText("214 Alder Street, Springfield")).toBeVisible();
  });

  it("on the cart's page, keeps the time and says the order is updated", async () => {
    query = "order=pickup";
    const kept = {
      fulfillment: "PICKUP",
      requestedTime: "2026-12-30T18:30:00-06:00",
      couponCode: "MOMO10",
    };
    sessionStorage.setItem(planKey("loc"), JSON.stringify(kept));
    show({ inCart: true });
    const dialog = within(await screen.findByRole("dialog"));
    // Asking for the way the order already goes changes nothing about it.
    expect(plan()).toEqual(kept);
    expect(dialog.getByRole("button", { name: /Update order/ })).toBeVisible();
    expect(dialog.queryByRole("button", { name: /Start order/ })).toBeNull();
    expect(dialog.queryByRole("button", { name: /Just looking/ })).toBeNull();
  });

  it("offers only what the location offers", async () => {
    query = "order=delivery";
    show({ location: { ...location, acceptsDelivery: false } });
    const dialog = within(await screen.findByRole("dialog"));
    // Asked for delivery, which this location does not do: pickup it is.
    expect(dialog.queryByRole("radio")).toBeNull();
    expect(dialog.queryByLabelText("Street address")).toBeNull();
    expect(dialog.getByText(/Ready in about 15 minutes/)).toBeVisible();
    expect(plan().fulfillment).not.toBe("DELIVERY");
  });

  it("asks a delivery-only location for the address, with no pickup to switch to", async () => {
    query = "order=pickup";
    server.use(
      http.post("*/api/v1/locations/loc/delivery-check", () =>
        HttpResponse.json({ deliverable: false }),
      ),
    );
    const user = show({ location: { ...location, acceptsPickup: false } });
    const dialog = await typeAddress(user);
    expect(dialog.queryByRole("radio")).toBeNull();
    expect(
      await dialog.findByText(
        "That address is outside the area we deliver to.",
      ),
    ).toBeVisible();
    expect(
      dialog.queryByRole("button", { name: "switch to pickup" }),
    ).toBeNull();
  });

  it("shows the fee and the smallest order as soon as the address is checked, and keeps it for checkout", async () => {
    inZone();
    const user = show();
    const dialog = await typeAddress(user);
    expect(
      await dialog.findByText("Delivery fee $3.99. Smallest order $10.00."),
    ).toBeVisible();
    expect(checks).toEqual([{ address }]);
    expect(kept()).toEqual({
      address,
      fee: { amount: "3.99", currency: "USD" },
      minimum: { amount: "10.00", currency: "USD" },
    });
    await user.click(dialog.getByRole("button", { name: /Start order/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Above the menu, the guest still sees where it goes and what it costs.
    expect(screen.getByText("Delivering to 18 Linden Court.")).toBeVisible();
    expect(
      screen.getByText(/Delivery fee \$3\.99\. Smallest order \$10\.00\./),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Change address" }),
    ).toBeVisible();
  });

  it("says an address is outside every zone and offers pickup", async () => {
    server.use(
      http.post("*/api/v1/locations/loc/delivery-check", () =>
        HttpResponse.json({
          deliverable: false,
          reason: "OUTSIDE_DELIVERY_ZONES",
        }),
      ),
    );
    const user = show();
    const dialog = await typeAddress(user);
    expect(
      await dialog.findByText(
        "That address is outside the area we deliver to.",
      ),
    ).toBeVisible();
    expect(kept()).toBeUndefined();
    // No delivery order starts without an address the location takes.
    await user.click(dialog.getByRole("button", { name: /Start order/ }));
    expect(dialog.getByRole("alert")).toHaveTextContent(
      "Check your delivery address first, or switch to pickup.",
    );
    await user.click(dialog.getByRole("button", { name: "switch to pickup" }));
    expect(dialog.getByRole("radio", { name: "Pickup" })).toBeChecked();
    await user.click(dialog.getByRole("button", { name: /Start order/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("lets a guest who is just looking go to the menu", async () => {
    const user = show();
    await user.click(
      await screen.findByRole("button", {
        name: "Just looking? See the menu first",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Add your address" }));
    expect(await screen.findByRole("dialog")).toBeVisible();
  });

  it("stays closed, and says nothing, for a pickup nobody asked to change", () => {
    query = "";
    const { container } = render(
      <OrderDetails
        location={location}
        restaurant="Namche Kitchen"
        manyLocations={false}
      />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lets a signed-in customer pick a saved address", async () => {
    inZone();
    session = { status: "signedIn", profile: { id: "c1" } } as Session;
    server.use(
      http.get("*/api/v1/me/addresses", () =>
        HttpResponse.json({
          content: [
            { id: "a1", label: "Home", isDefault: true, ...address },
            {
              id: "a2",
              label: "Work",
              ...address,
              line1: "400 Market Street",
            },
          ],
        }),
      ),
    );
    const user = show();
    const dialog = within(await screen.findByRole("dialog"));
    // The usual address is checked without a press.
    expect(await dialog.findByRole("radio", { name: /Home/ })).toBeChecked();
    expect(
      await dialog.findByText("Delivery fee $3.99. Smallest order $10.00."),
    ).toBeVisible();
    await user.click(dialog.getByRole("radio", { name: /Work/ }));
    await waitFor(() =>
      expect(kept()?.address.line1).toBe("400 Market Street"),
    );
  });
});

describe("address suggestions", () => {
  const parts = [
    { longText: "18", shortText: "18", types: ["street_number"] },
    { longText: "Linden Court", shortText: "Linden Ct", types: ["route"] },
    { longText: "Springfield", shortText: "Springfield", types: ["locality"] },
    {
      longText: "Illinois",
      shortText: "IL",
      types: ["administrative_area_level_1"],
    },
    { longText: "62704", shortText: "62704", types: ["postal_code"] },
  ];

  it("are plain fields when the restaurant's settings hold no map key", async () => {
    show();
    const dialog = within(await screen.findByRole("dialog"));
    const street = dialog.getByLabelText("Street address");
    expect(street).not.toHaveAttribute("role");
    expect(street).toHaveAttribute("autocomplete", "address-line1");
    expect(dialog.queryByRole("listbox")).toBeNull();
    expect(document.head.querySelector("script[src*='googleapis']")).toBeNull();
  });

  it("come from Google Maps with a key, and a picked one is filled in and checked", async () => {
    inZone();
    const asked: unknown[] = [];
    window.google = {
      maps: {
        importLibrary: async () => ({
          AutocompleteSessionToken: class {},
          AutocompleteSuggestion: {
            fetchAutocompleteSuggestions: async (request) => {
              asked.push(request);
              return {
                suggestions: [
                  {
                    placePrediction: {
                      text: { text: "18 Linden Court, Springfield, IL, USA" },
                      toPlace: () => ({
                        addressComponents: parts,
                        fetchFields: async () => ({}),
                      }),
                    },
                  },
                  {
                    placePrediction: {
                      text: { text: "18 Linden Lane, Decatur, IL, USA" },
                      toPlace: () => ({ fetchFields: async () => ({}) }),
                    },
                  },
                ],
              };
            },
          },
        }),
      },
    };
    const user = show({ mapsKey: "browser-key" });
    const dialog = within(await screen.findByRole("dialog"));
    const street = dialog.getByRole("combobox", { name: "Street address" });
    await user.type(street, "18 Li");
    const options = await dialog.findAllByRole("option");
    expect(options.map((one) => one.textContent)).toEqual([
      "18 Linden Court, Springfield, IL, USA",
      "18 Linden Lane, Decatur, IL, USA",
    ]);
    expect(street).toHaveAttribute("aria-expanded", "true");
    expect(asked.at(-1)).toMatchObject({
      input: "18 Li",
      includedRegionCodes: ["US"],
    });
    // By keyboard: down to the first address, Enter to take it.
    await user.keyboard("{ArrowDown}");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(street).toHaveValue("18 Linden Court"));
    expect(dialog.getByLabelText("City")).toHaveValue("Springfield");
    expect(dialog.getByLabelText("State or region")).toHaveValue("IL");
    expect(dialog.getByLabelText("ZIP or postal code")).toHaveValue("62704");
    expect(
      await dialog.findByText("Delivery fee $3.99. Smallest order $10.00."),
    ).toBeVisible();
    expect(checks).toEqual([{ address }]);
    expect(dialog.queryByRole("option")).toBeNull();
  });

  it("leave the fields usable when Google cannot be reached", async () => {
    inZone();
    window.google = {
      maps: {
        importLibrary: async () => {
          throw new Error("offline");
        },
      },
    };
    const user = show({ mapsKey: "browser-key" });
    const dialog = await typeAddress(user);
    expect(
      await dialog.findByText("Delivery fee $3.99. Smallest order $10.00."),
    ).toBeVisible();
    expect(dialog.queryByRole("option")).toBeNull();
  });

  it("reads Google's parts into the backend's fields, or not at all", () => {
    expect(addressFrom(parts)).toEqual({
      line1: "18 Linden Court",
      city: "Springfield",
      region: "IL",
      postalCode: "62704",
    });
    // A town without a house number is not an address to deliver to.
    expect(addressFrom(parts.slice(2))).toBeUndefined();
  });
});

describe("when the order is wanted", () => {
  const later: Location = {
    ...location,
    scheduledOrders: { enabled: true, daysAhead: 7 },
  };
  const kept = () => JSON.parse(sessionStorage.getItem(planKey("loc")) ?? "{}");

  it("is as soon as possible, or a time picked on the calendar", async () => {
    // Noon at the restaurant: the evening's times are still to come.
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-03-14T17:00:00Z"),
    });
    query = "order=pickup";
    server.use(
      http.get("*/api/v1/locations/loc/order-times", ({ request }) =>
        HttpResponse.json({
          times: [`${new URL(request.url).searchParams.get("date")}T23:30:00Z`],
        }),
      ),
    );
    const user = show({ location: later });
    const dialog = within(
      await screen.findByRole("dialog", { name: "Order details" }),
    );
    const when = within(
      dialog.getByRole("group", { name: "When would you like it?" }),
    );
    expect(
      when.getByRole("radio", { name: /^Pickup ASAP Ready in about 15/ }),
    ).toBeChecked();
    expect(when.queryByRole("grid")).toBeNull();
    await user.click(
      when.getByRole("radio", {
        name: "Schedule pickup Any time in the next 7 days",
      }),
    );
    expect(when.getByRole("grid")).toBeVisible();

    // Without a time there is nothing to start with.
    const start = dialog.getByRole("button", { name: /^Start order/ });
    expect(start).toHaveTextContent("Pick a time");
    await user.click(start);
    expect(dialog.getByRole("alert")).toHaveTextContent(
      "Pick a time first, or order for as soon as possible.",
    );
    await user.click(await when.findByRole("button", { name: /^[56]:30 pm$/ }));
    expect(kept().requestedTime).toMatch(/T23:30:00Z$/);
    expect(dialog.getByRole("alert")).toBeEmptyDOMElement();
    expect(start).toHaveTextContent(/Today, [56]:30 pm$/);

    // And back.
    await user.click(when.getByRole("radio", { name: /^Pickup ASAP/ }));
    expect(kept()).toEqual({ fulfillment: "PICKUP" });
    expect(when.queryByRole("grid")).toBeNull();
    await user.click(start);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

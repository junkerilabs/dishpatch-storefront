import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { dayAfter, todayIn } from "./location-rules";
import { LocationSettings } from "./location-settings";
import { NewLocation } from "./new-location";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/settings",
  useSearchParams: () => new URLSearchParams("location=loc-maple"),
  useRouter: () => ({ push, replace: vi.fn() }),
}));
const signedIn = {
  status: "signedIn",
  profile: { id: "o", roles: ["OWNER"] } as { id: string; roles: string[] },
};
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => signedIn,
}));

const refuse = (status: number, code: string, errors?: object[]) =>
  HttpResponse.json(
    { code, status, title: code, errors },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

const zone = "America/Chicago";
const today = todayIn(zone, new Date());
const tomorrow = dayAfter(today);
const yesterday = (() => {
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 2);
  return day.toISOString().slice(0, 10);
})();

type Place = Record<string, unknown> & { version: number };
let places: Record<string, Place>;
let special: {
  date: string;
  opensAt?: string;
  closesAt?: string;
  note?: string;
}[];
let sent: { call: string; body?: unknown; version?: string | null }[];
const answer = (place: Place) => {
  const { version, ...body } = place;
  return HttpResponse.json(body, { headers: { ETag: `"${version}"` } });
};

const locations = [
  { id: "loc-maple", name: "Maple Avenue", timeZone: zone, openNow: true },
  { id: "loc-east", name: "Eastgate", timeZone: zone, openNow: true },
];

beforeEach(() => {
  push.mockClear();
  signedIn.profile = { id: "o", roles: ["OWNER"] };
  sent = [];
  special = [
    { date: yesterday, note: "Over" },
    { date: tomorrow, note: "Staff party" },
  ];
  places = {
    "loc-maple": {
      version: 4,
      id: "loc-maple",
      name: "Maple Avenue",
      slug: "maple-avenue",
      currency: "USD",
      timeZone: zone,
      phone: "+12175550142",
      address: {
        line1: "214 Alder Street",
        city: "Springfield",
        region: "IL",
        postalCode: "62701",
        countryCode: "US",
      },
      taxRate: "0.0825",
      restaurantFee: "0.00",
      deliveryFee: "3.99",
      minOrderAmount: "10.00",
      preparationMinutes: 20,
      lastOrderBufferMinutes: 15,
      acceptsPickup: true,
      acceptsDelivery: true,
      acceptingOrders: true,
      autoAcceptOrders: true,
      cateringInquiries: true,
      settings: {
        sendOrderEmails: true,
        scheduledOrders: { enabled: true, daysAhead: 3 },
        paymentMethods: { online: true, cashOnPickup: true },
        tips: { enabled: true, percentages: [10, 15, 20] },
        socialLinks: {},
      },
      weeklyHours: [
        { day: "MONDAY", opensAt: "11:30:00", closesAt: "22:00:00" },
        { day: "FRIDAY", opensAt: "17:00:00", closesAt: "02:00:00" },
      ],
    },
    "loc-east": {
      version: 9,
      id: "loc-east",
      name: "Eastgate",
      timeZone: zone,
      currency: "USD",
      address: { countryCode: "US" },
      weeklyHours: [],
    },
  };
  const place = (id: unknown) => places[String(id)] as Place;
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({ content: locations }),
    ),
    http.get("*/api/v1/locations/:id", () =>
      HttpResponse.json({ id: "loc-maple", specialHours: special }),
    ),
    http.get("*/api/v1/admin/locations/:id", ({ params }) =>
      answer(place(params.id)),
    ),
    http.put(
      "*/api/v1/admin/locations/:id/hours",
      async ({ request, params }) => {
        const body = (await request.json()) as { windows: unknown[] };
        const version = request.headers.get("If-Match");
        sent.push({ call: `hours ${params.id}`, body, version });
        const one = place(params.id);
        if (version !== `"${one.version}"`) return refuse(412, "STALE_VERSION");
        one.weeklyHours = body.windows;
        one.version += 1;
        return answer(one);
      },
    ),
    http.put("*/api/v1/admin/locations/:id", async ({ request, params }) => {
      const body = (await request.json()) as Record<string, unknown>;
      const version = request.headers.get("If-Match");
      sent.push({ call: "update", body, version });
      const one = place(params.id);
      if (version !== `"${one.version}"`) return refuse(412, "STALE_VERSION");
      if (body.phone === "+10000000")
        return refuse(400, "VALIDATION_FAILED", [
          { field: "phone", message: "is not a phone number" },
        ]);
      Object.assign(one, body, { version: one.version + 1 });
      return answer(one);
    }),
    http.delete("*/api/v1/admin/locations/:id", ({ request, params }) => {
      sent.push({
        call: `archive ${params.id}`,
        version: request.headers.get("If-Match"),
      });
      return new HttpResponse(null, { status: 204 });
    }),
    http.post("*/api/v1/admin/locations", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      sent.push({ call: "create", body });
      if (body.slug === "maple-avenue")
        return refuse(409, "LOCATION_SLUG_TAKEN");
      return HttpResponse.json(
        { ...body, id: "loc-new" },
        { status: 201, headers: { ETag: '"0"' } },
      );
    }),
    http.put(
      "*/api/v1/admin/locations/:id/special-hours/:date",
      async ({ request, params }) => {
        const body = (await request.json()) as object;
        sent.push({ call: `special ${params.date}`, body });
        special = [
          ...special.filter((day) => day.date !== params.date),
          { date: String(params.date), ...body },
        ];
        return new HttpResponse(null, { status: 204 });
      },
    ),
    http.delete(
      "*/api/v1/admin/locations/:id/special-hours/:date",
      ({ params }) => {
        sent.push({ call: `unspecial ${params.date}` });
        special = special.filter((day) => day.date !== params.date);
        return new HttpResponse(null, { status: 204 });
      },
    ),
    http.post(
      "*/api/v1/admin/locations/:id/closure",
      async ({ request, params }) => {
        const body = (await request.json()) as { until: string };
        sent.push({ call: "pause", body });
        const one = place(params.id);
        one.closedUntil = body.until;
        one.version += 1;
        return answer(one);
      },
    ),
    http.delete("*/api/v1/admin/locations/:id/closure", ({ params }) => {
      sent.push({ call: "open again" });
      const one = place(params.id);
      delete one.closedUntil;
      one.version += 1;
      return answer(one);
    }),
    http.post("*/api/v1/admin/locations/:id/geocode", () => {
      sent.push({ call: "geocode" });
      return refuse(422, "ADDRESS_NOT_FOUND");
    }),
  );
});

const show = (owner = true) =>
  render(
    <Providers>
      <LocationSettings
        locationId="loc-maple"
        locations={locations}
        owner={owner}
        uploadOrigin=""
      />
    </Providers>,
  );
const card = (name: RegExp | string) => screen.findByRole("region", { name });

describe("a location without a tax rate", () => {
  it("says that guests are charged no sales tax, with the way to set it", async () => {
    places["loc-maple"].taxRate = "0.00000";
    show();
    const link = await screen.findByRole("link", { name: "Set the tax rate" });
    expect(link).toHaveAttribute(
      "href",
      "/admin/settings?location=loc-maple&tab=fees",
    );
    expect(link.closest("p")).toHaveTextContent(
      "Maple Avenue charges guests no sales tax: its rate is 0.",
    );
  });

  it("says nothing once there is a rate", async () => {
    show();
    await card(/Opening hours · Maple Avenue/);
    expect(screen.queryByText(/no sales tax/)).toBeNull();
  });
});

describe("opening hours", () => {
  it("show the saved week, closed days, and hours past midnight", async () => {
    show();
    const hours = await card(/Opening hours · Maple Avenue/);
    expect(within(hours).getByLabelText("Monday opens")).toHaveValue("11:30");
    expect(within(hours).getByLabelText("Monday closes")).toHaveValue("22:00");
    expect(
      within(hours).getByRole("switch", { name: "Open on Tuesday" }),
    ).not.toBeChecked();
    expect(within(hours).getByLabelText("Friday closes")).toHaveValue("02:00");
    expect(within(hours).getByText("the next day")).toBeVisible();
    expect(
      within(hours).getByText(/last order is taken 15 minutes before closing/),
    ).toBeVisible();
  });

  it("save a second opening time on a day, with the version read", async () => {
    const user = userEvent.setup();
    show();
    const hours = await card(/Opening hours/);
    await user.click(
      within(hours).getByRole("button", {
        name: "Add another opening time on Monday",
      }),
    );
    await user.clear(within(hours).getByLabelText("Monday closes"));
    await user.type(within(hours).getByLabelText("Monday closes"), "14:00");
    await user.type(
      within(hours).getByLabelText("Monday second opens"),
      "17:00",
    );
    await user.type(
      within(hours).getByLabelText("Monday second closes"),
      "01:00",
    );
    await user.click(
      within(hours).getByRole("button", { name: "Save opening hours" }),
    );
    expect(await within(hours).findByText(/^Saved\./)).toBeVisible();
    expect(sent).toEqual([
      {
        call: "hours loc-maple",
        version: '"4"',
        body: {
          windows: [
            { day: "MONDAY", opensAt: "11:30:00", closesAt: "14:00:00" },
            { day: "MONDAY", opensAt: "17:00:00", closesAt: "01:00:00" },
            { day: "FRIDAY", opensAt: "17:00:00", closesAt: "02:00:00" },
          ],
        },
      },
    ]);
  });

  it("do not send opening times that overlap", async () => {
    const user = userEvent.setup();
    show();
    const hours = await card(/Opening hours/);
    await user.click(
      within(hours).getByRole("button", {
        name: "Add another opening time on Monday",
      }),
    );
    await user.type(
      within(hours).getByLabelText("Monday second opens"),
      "21:00",
    );
    await user.type(
      within(hours).getByLabelText("Monday second closes"),
      "23:00",
    );
    await user.click(
      within(hours).getByRole("button", { name: "Save opening hours" }),
    );
    expect(
      await within(hours).findByText("Two opening times overlap."),
    ).toBeVisible();
    expect(sent).toEqual([]);
  });

  it("keep what was typed when someone else changed the location", async () => {
    const user = userEvent.setup();
    show();
    const hours = await card(/Opening hours/);
    await user.click(
      within(hours).getByRole("switch", { name: "Open on Monday" }),
    );
    // Someone pauses the location meanwhile: its version moves on.
    (places["loc-maple"] as Place).version = 5;
    await user.click(
      within(hours).getByRole("button", { name: "Save opening hours" }),
    );
    expect(
      await within(hours).findByText("Someone else changed this"),
    ).toBeVisible();
    expect(
      within(hours).getByRole("switch", { name: "Open on Monday" }),
    ).not.toBeChecked();
    await user.click(
      within(hours).getByRole("button", { name: "Load the newer version" }),
    );
    await waitFor(() =>
      expect(
        within(hours).queryByText("Someone else changed this"),
      ).not.toBeInTheDocument(),
    );
    expect(
      within(hours).getByRole("switch", { name: "Open on Monday" }),
    ).not.toBeChecked();
    await user.click(
      within(hours).getByRole("button", { name: "Save opening hours" }),
    );
    expect(await within(hours).findByText(/^Saved\./)).toBeVisible();
    expect(sent.map((one) => one.version)).toEqual(['"4"', '"5"']);
  });

  it("copy the saved week to another location, with that one’s version", async () => {
    const user = userEvent.setup();
    show();
    const hours = await card(/Opening hours/);
    await user.click(
      within(hours).getByRole("button", { name: "Copy to Eastgate" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/whole week at Eastgate/)).toBeVisible();
    await user.click(
      within(dialog).getByRole("button", { name: "Copy the hours" }),
    );
    expect(
      await screen.findByText("Eastgate now has these opening hours."),
    ).toBeVisible();
    expect(sent[0]).toMatchObject({ call: "hours loc-east", version: '"9"' });
    expect(places["loc-east"]?.weeklyHours).toHaveLength(2);
  });
});

describe("special days", () => {
  it("list the days to come and leave out the ones that are over", async () => {
    show();
    const days = await card("Special days");
    expect(await within(days).findByText(/Staff party/)).toBeVisible();
    expect(within(days).getByText("Closed")).toBeVisible();
    expect(within(days).queryByText(/Over/)).not.toBeInTheDocument();
  });

  it("close a day, with a note for guests", async () => {
    const user = userEvent.setup();
    show();
    const days = await card("Special days");
    await user.click(within(days).getByRole("button", { name: "Add a day" }));
    await user.click(
      within(days).getByRole("button", { name: "Save the day" }),
    );
    expect(await within(days).findByText("Choose the date.")).toBeVisible();
    await user.type(within(days).getByLabelText("Date"), today);
    await user.type(
      within(days).getByLabelText("Note for guests (optional)"),
      "Closed for the holiday",
    );
    await user.click(
      within(days).getByRole("button", { name: "Save the day" }),
    );
    expect(
      await within(days).findByText(/Closed all day · Closed for the holiday/),
    ).toBeVisible();
    expect(sent).toEqual([
      { call: `special ${today}`, body: { note: "Closed for the holiday" } },
    ]);
  });

  it("open a day at other hours, and remove a day", async () => {
    const user = userEvent.setup();
    show();
    const days = await card("Special days");
    await within(days).findByText(/Staff party/);
    await user.click(within(days).getByRole("button", { name: "Add a day" }));
    await user.type(within(days).getByLabelText("Date"), tomorrow);
    expect(within(days).getByText(/already has special hours/)).toBeVisible();
    await user.click(within(days).getByLabelText("Open at other hours"));
    await user.clear(within(days).getByLabelText("Closes"));
    await user.type(within(days).getByLabelText("Closes"), "00:30");
    expect(within(days).getByText("the next day")).toBeVisible();
    await user.click(
      within(days).getByRole("button", { name: "Save the day" }),
    );
    expect(
      await within(days).findByText("Open 11:00 AM to 12:30 AM the next day"),
    ).toBeVisible();
    expect(sent[0]).toEqual({
      call: `special ${tomorrow}`,
      body: { opensAt: "11:00:00", closesAt: "00:30:00" },
    });
    await user.click(within(days).getByRole("button", { name: /^Remove / }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("The weekly hours apply on that date again."),
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole("button", { name: "Remove the day" }),
    );
    expect(
      await within(days).findByText(/No special days are coming up/),
    ).toBeVisible();
    expect(sent[1]).toEqual({ call: `unspecial ${tomorrow}` });
  });
});

describe("the pause", () => {
  it("pauses online orders for half an hour and opens them again", async () => {
    const user = userEvent.setup();
    show();
    const pause = await card("Pause online orders");
    const before = Date.now();
    await user.click(within(pause).getByRole("button", { name: "30 minutes" }));
    expect(
      await within(pause).findByText(/Online orders are paused until/),
    ).toBeVisible();
    const until = Date.parse((sent[0]?.body as { until: string })?.until);
    expect(until - before).toBeGreaterThanOrEqual(30 * 60_000 - 1000);
    expect(until - before).toBeLessThan(31 * 60_000);
    await user.click(within(pause).getByRole("button", { name: "Open again" }));
    expect(
      await within(pause).findByRole("button", { name: "1 hour" }),
    ).toBeVisible();
    expect(sent[1]).toEqual({ call: "open again" });
  });
});

describe("ordering", () => {
  it("shows what is saved, and says automatic acceptance counts for new orders", async () => {
    show();
    const ordering = await card("Ordering");
    expect(
      within(ordering).getByRole("switch", {
        name: "Accept orders automatically",
      }),
    ).toBeChecked();
    expect(
      within(ordering).getByText(/A change counts for new orders only/),
    ).toBeVisible();
    expect(within(ordering).getByLabelText("Tip percentages")).toHaveValue(
      "10, 15, 20",
    );
    expect(
      within(ordering).getByLabelText("Card, when ordering"),
    ).toBeChecked();
    expect(
      within(ordering).getByLabelText("Cash on delivery"),
    ).not.toBeChecked();
    expect(within(ordering).getByLabelText("Smallest order (USD)")).toHaveValue(
      "10.00",
    );
    expect(
      within(ordering).getByRole("switch", { name: "Orders for later" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(within(ordering).getByLabelText("Days ahead")).toHaveValue("3");
    // Catering inquiries have no control here yet.
    expect(within(ordering).queryByText(/catering/i)).not.toBeInTheDocument();
  });

  it("saves its own part and sends the rest back as it was", async () => {
    const user = userEvent.setup();
    show();
    const ordering = await card("Ordering");
    await user.click(
      within(ordering).getByRole("switch", {
        name: "Accept orders automatically",
      }),
    );
    await user.click(within(ordering).getByLabelText("Cash on delivery"));
    await user.clear(
      within(ordering).getByLabelText("Smallest delivery order (USD)"),
    );
    await user.type(
      within(ordering).getByLabelText("Smallest delivery order (USD)"),
      "25",
    );
    await user.clear(
      within(ordering).getByLabelText("Preparation time (minutes)"),
    );
    await user.type(
      within(ordering).getByLabelText("Preparation time (minutes)"),
      "30",
    );
    await user.click(
      within(ordering).getByRole("button", { name: "Save ordering" }),
    );
    expect(await within(ordering).findByText(/^Saved\./)).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      call: "update",
      version: '"4"',
      body: {
        autoAcceptOrders: false,
        paymentMethods: {
          online: true,
          cashOnPickup: true,
          cashOnDelivery: true,
        },
        deliveryMinOrderAmount: "25",
        preparationMinutes: 30,
        minOrderAmount: "10.00",
        // Sent back as they were.
        name: "Maple Avenue",
        taxRate: "0.0825",
        restaurantFee: "0.00",
        sendOrderEmails: true,
        scheduledOrders: { enabled: true, daysAhead: 3 },
        cateringInquiries: true,
        tips: { enabled: true, percentages: [10, 15, 20] },
      },
    });
  });

  it("turns orders for later on, two weeks ahead to start with", async () => {
    // What the backend holds for a new location: off.
    (places["loc-maple"].settings as Place).scheduledOrders = {
      enabled: false,
      daysAhead: 14,
    };
    const user = userEvent.setup();
    show();
    const ordering = await card("Ordering");
    const later = within(ordering).getByRole("switch", {
      name: "Orders for later",
    });
    expect(later).toHaveAttribute("aria-checked", "false");
    expect(within(ordering).queryByLabelText("Days ahead")).toBeNull();
    await user.click(later);
    const days = within(ordering).getByLabelText("Days ahead");
    expect(days).toHaveValue("14");
    const save = within(ordering).getByRole("button", {
      name: "Save ordering",
    });
    for (const refused of ["0", "31", "two", ""]) {
      await user.clear(days);
      if (refused) await user.type(days, refused);
      await user.click(save);
      await waitFor(() =>
        expect(days).toHaveAccessibleDescription(
          /Enter a whole number from 1 to 30\./,
        ),
      );
    }
    expect(sent).toEqual([]);
    await user.clear(days);
    await user.type(days, "7");
    await user.click(save);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toMatchObject({
      scheduledOrders: { enabled: true, daysAhead: 7 },
    });
  });

  it("turns orders for later off and keeps the days it had", async () => {
    const user = userEvent.setup();
    show();
    const ordering = await card("Ordering");
    // A number that cannot be saved does not stand in the way once hidden.
    const days = within(ordering).getByLabelText("Days ahead");
    await user.clear(days);
    await user.type(days, "99");
    await user.click(
      within(ordering).getByRole("switch", { name: "Orders for later" }),
    );
    await user.click(
      within(ordering).getByRole("button", { name: "Save ordering" }),
    );
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toMatchObject({
      scheduledOrders: { enabled: false, daysAhead: 3 },
    });
  });

  it("does not send tips it cannot read", async () => {
    const user = userEvent.setup();
    show();
    const ordering = await card("Ordering");
    await user.clear(within(ordering).getByLabelText("Tip percentages"));
    await user.type(within(ordering).getByLabelText("Tip percentages"), "lots");
    await user.click(
      within(ordering).getByRole("button", { name: "Save ordering" }),
    );
    expect(
      await within(ordering).findByText(/Up to 6 whole percentages/),
    ).toBeVisible();
    expect(sent).toEqual([]);
  });
});

describe("details", () => {
  it("saves a new address and shows the backend’s word on a field", async () => {
    const user = userEvent.setup();
    show();
    const details = await card("Details");
    const street = within(details).getByLabelText("Street address");
    await user.clear(street);
    await user.type(street, "9 Maple Avenue");
    const phone = within(details).getByLabelText("Phone");
    await user.clear(phone);
    await user.type(phone, "+10000000");
    await user.click(
      within(details).getByRole("button", { name: "Save details" }),
    );
    expect(
      await within(details).findByText("is not a phone number"),
    ).toBeVisible();
    expect(within(details).queryByText(/^Saved\./)).not.toBeInTheDocument();
    await user.clear(phone);
    await user.type(phone, "+12175550199");
    await user.click(
      within(details).getByRole("button", { name: "Save details" }),
    );
    expect(await within(details).findByText(/^Saved\./)).toBeVisible();
    expect(sent[1]).toMatchObject({
      version: '"4"',
      body: {
        phone: "+12175550199",
        address: { line1: "9 Maple Avenue", city: "Springfield" },
        timeZone: zone,
        deliveryFee: "3.99",
      },
    });
  });

  it("says when the map does not find the address", async () => {
    const user = userEvent.setup();
    show();
    const details = await card("Details");
    expect(within(details).getByText(/not on the map yet/)).toBeVisible();
    await user.click(
      within(details).getByRole("button", {
        name: "Place it from the address",
      }),
    );
    expect(
      await within(details).findByText(/The map did not find this address/),
    ).toBeVisible();
  });
});

describe("opening and archiving", () => {
  it("lets only an owner archive, and says what stops", async () => {
    const user = userEvent.setup();
    const { unmount } = show(false);
    await card("Ordering");
    expect(
      screen.queryByRole("button", { name: "Archive Maple Avenue" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Add a location" }),
    ).not.toBeInTheDocument();
    unmount();

    show();
    await user.click(
      await screen.findByRole("button", { name: "Archive Maple Avenue" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(/Guests can no longer see it or order from it/),
    ).toBeVisible();
    expect(within(dialog).getByText(/web name stays taken/)).toBeVisible();
    await user.click(
      within(dialog).getByRole("button", { name: "Archive location" }),
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/settings"));
    expect(sent).toEqual([{ call: "archive loc-maple", version: '"4"' }]);
  });

  it("opens a location, with a web name made from its name", async () => {
    const user = userEvent.setup();
    render(
      <Providers>
        <NewLocation />
      </Providers>,
    );
    const name = await screen.findByLabelText("Name");
    // The first location lends its zone, country and currency.
    await waitFor(() =>
      expect(screen.getByLabelText("Currency")).toHaveValue("USD"),
    );
    await user.type(name, "Maple Avenue");
    expect(screen.getByLabelText("Web name")).toHaveValue("maple-avenue");
    await user.type(screen.getByLabelText("Phone"), "+12175550100");
    await user.type(screen.getByLabelText("Order number prefix"), "MA-");
    await user.type(screen.getByLabelText("Street address"), "1 Oak Street");
    await user.type(screen.getByLabelText("City"), "Springfield");
    await user.type(screen.getByLabelText("State or region"), "IL");
    await user.type(screen.getByLabelText("Postal code"), "62701");
    await user.click(screen.getByRole("button", { name: "Add the location" }));
    expect(await screen.findByText(/already uses that web name/)).toBeVisible();
    await user.clear(screen.getByLabelText("Web name"));
    await user.type(screen.getByLabelText("Web name"), "maple-two");
    await user.click(screen.getByRole("button", { name: "Add the location" }));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/admin/settings?location=loc-new"),
    );
    expect(sent[1]).toEqual({
      call: "create",
      body: {
        slug: "maple-two",
        name: "Maple Avenue",
        phone: "+12175550100",
        address: {
          line1: "1 Oak Street",
          city: "Springfield",
          region: "IL",
          postalCode: "62701",
          countryCode: "US",
        },
        timeZone: zone,
        currency: "USD",
        orderPrefix: "MA-",
      },
    });
  });

  it("tells a manager that only an owner opens a location", () => {
    signedIn.profile = { id: "m", roles: ["MANAGER"] };
    render(
      <Providers>
        <NewLocation />
      </Providers>,
    );
    expect(screen.getByText("Only an owner opens a location.")).toBeVisible();
  });
});

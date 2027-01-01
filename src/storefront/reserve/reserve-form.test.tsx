import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, expect, test, vi } from "vitest";
import { setAccessToken } from "@/api/http";
import { server } from "@/api/mock-server";
import type { Session } from "@/api/session";
import { ReserveForm } from "./reserve-form";

let session: Session = { status: "signedOut" };
vi.mock("@/api/session", () => ({ useSession: () => session }));
afterEach(() => {
  setAccessToken(undefined);
  session = { status: "signedOut" };
});

const show = () =>
  render(
    <ReserveForm
      locationId="loc"
      locationName="Maple Avenue"
      phone="+12175550100"
      phoneLabel="(217) 555-0100"
      countryCode="US"
      minPartySize={1}
      maxPartySize={6}
      firstDate="2026-03-14"
      lastDate="2026-04-13"
      timeZone="America/Chicago"
      linkPath="/reservations"
      now={new Date("2026-03-14T18:00:00Z")}
    />,
  );
const seven = { startsAt: "2026-03-15T00:00:00Z" };
const half = { startsAt: "2026-03-15T00:30:00Z" };
const openTimes = (times: object[] | (() => object[])) =>
  http.get("*/api/v1/locations/loc/reservation-times", ({ request }) => {
    const asked = new URL(request.url).searchParams;
    return HttpResponse.json({
      date: asked.get("date"),
      partySize: Number(asked.get("partySize")),
      times: typeof times === "function" ? times() : times,
    });
  });

async function fillGuest() {
  await userEvent.type(screen.getByLabelText("Full name"), "Asha Rai");
  await userEvent.type(screen.getByLabelText("Phone number"), "2175550123");
  await userEvent.type(screen.getByLabelText("Email"), "asha@example.test");
}

test("only the location's party sizes and days are offered, and no occasion", async () => {
  server.use(openTimes([seven]));
  show();
  const guests = screen.getByRole("group", { name: "How many guests?" });
  expect(
    within(guests)
      .getAllByRole("radio")
      .map((radio) => radio.closest("label")?.textContent),
  ).toEqual([
    "1 guest",
    "2 guests",
    "3 guests",
    "4 guests",
    "5 guests",
    "6 guests",
    "7 or more",
  ]);
  // One month at a time, from today to the last day the location takes.
  const days = screen.getByRole("group", { name: "Which day?" });
  const day = (name: RegExp) => within(days).getByRole("button", { name });
  expect(within(days).getByRole("grid", { name: "March 2026" })).toBeVisible();
  expect(day(/March 13th, 2026/)).toBeDisabled();
  expect(day(/^Today, Saturday, March 14th, 2026, selected$/)).toBeEnabled();
  expect(day(/March 31st, 2026/)).toBeEnabled();
  expect(day(/Previous Month/)).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(day(/Next Month/));
  expect(
    await within(days).findByRole("grid", { name: "April 2026" }),
  ).toBeVisible();
  expect(day(/April 13th, 2026/)).toBeEnabled();
  expect(day(/April 14th, 2026/)).toBeDisabled();
  expect(day(/Next Month/)).toHaveAttribute("aria-disabled", "true");
  expect(screen.queryByText(/occasion|text you|15 minutes/i)).toBeNull();
  expect(await screen.findByRole("button", { name: "7:00 pm" })).toBeVisible();
});

test("a party over the largest size is told to call", async () => {
  server.use(openTimes([seven]));
  show();
  await userEvent.click(screen.getByRole("radio", { name: "7 or more" }));
  expect(screen.getByRole("status")).toHaveTextContent(
    "Tables for 7 or more are not booked online. Please call Maple Avenue on (217) 555-0100.",
  );
  expect(
    screen.queryByRole("button", { name: /^Confirm reservation/ }),
  ).toBeNull();
});

test("a day with no open times says so", async () => {
  server.use(openTimes([]));
  show();
  expect(
    await screen.findByText(
      "No tables are open for 2 guests on Saturday, March 14. Try another day.",
    ),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: /^Confirm reservation/ }),
  ).toBeDisabled();
});

test("one press makes one booking, with the same key when it is sent again", async () => {
  const keys: (string | null)[] = [];
  let sent: unknown;
  let fail = true;
  server.use(
    openTimes([seven, half]),
    http.post("*/api/v1/locations/loc/reservations", async ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      sent = await request.json();
      if (fail) return HttpResponse.error();
      return HttpResponse.json(
        {
          linkToken: "link-1",
          reservation: {
            partySize: 4,
            startsAt: seven.startsAt,
            timeZone: "America/Chicago",
            email: "asha@example.test",
            locationName: "Maple Avenue",
          },
        },
        { status: 201 },
      );
    }),
  );
  show();
  await userEvent.click(screen.getByRole("radio", { name: /^4\s*guests$/ }));
  await userEvent.click(await screen.findByRole("button", { name: "7:00 pm" }));
  expect(screen.getByText("4 guests · Today · 7:00 pm")).toBeVisible();
  await fillGuest();
  await userEvent.type(
    screen.getByLabelText(/Anything we should know/),
    "A high chair, please.",
  );
  await userEvent.click(
    screen.getByRole("button", { name: /^Confirm reservation/ }),
  );
  // The connection dropped: every word stays, and the guest presses again.
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /will not book twice/,
  );
  expect(screen.getByLabelText("Full name")).toHaveValue("Asha Rai");
  fail = false;
  await userEvent.click(
    screen.getByRole("button", { name: /^Confirm reservation/ }),
  );
  expect(
    await screen.findByRole("heading", { name: "Your table is booked" }),
  ).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent(
    "4 guests · Saturday, March 14 at 7:00 pm",
  );
  expect(screen.getByText(/A confirmation is on its way to/)).toHaveTextContent(
    "asha@example.test",
  );
  expect(
    screen.getByRole("link", { name: "See or cancel this booking" }),
  ).toHaveAttribute("href", "/reservations?token=link-1");
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  expect(sent).toEqual({
    name: "Asha Rai",
    phone: "+12175550123",
    email: "asha@example.test",
    note: "A high chair, please.",
    partySize: 4,
    startsAt: seven.startsAt,
  });
});

test.each([
  ["OWNER", null],
  ["CUSTOMER", "Bearer a-token"],
] as const)("a booking by someone signed in as %s", async (role, sentAs) => {
  setAccessToken("a-token");
  session = { status: "signedIn", profile: { id: "p1", roles: [role] } };
  const signIns: (string | null)[] = [];
  server.use(
    openTimes([seven]),
    http.post("*/api/v1/locations/loc/reservations", ({ request }) => {
      signIns.push(request.headers.get("Authorization"));
      return HttpResponse.json({ linkToken: "link-1", reservation: {} });
    }),
  );
  show();
  await userEvent.click(await screen.findByRole("button", { name: "7:00 pm" }));
  await fillGuest();
  await userEvent.click(
    screen.getByRole("button", { name: /^Confirm reservation/ }),
  );
  await screen.findByRole("heading", { name: "Your table is booked" });
  // The backend takes a booking from a customer or a guest, never from staff.
  expect(signIns).toEqual([sentAs]);
});

test("a time taken a moment ago is explained, and the others are offered", async () => {
  let open = [seven, half];
  server.use(
    openTimes(() => open),
    http.post("*/api/v1/locations/loc/reservations", () => {
      open = [half];
      return HttpResponse.json(
        { code: "RESERVATION_TIME_UNAVAILABLE", status: 409 },
        { status: 409 },
      );
    }),
  );
  show();
  await userEvent.click(await screen.findByRole("button", { name: "7:00 pm" }));
  await fillGuest();
  await userEvent.click(
    screen.getByRole("button", { name: /^Confirm reservation/ }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "That time was taken a moment ago. Here are the times still open: please pick another.",
  );
  await expect
    .poll(() => screen.queryByRole("button", { name: "7:00 pm" }))
    .toBeNull();
  expect(
    await screen.findByRole("button", { name: "7:30 pm" }),
  ).toHaveAttribute("aria-pressed", "false");
  expect(
    screen.getByRole("button", { name: /^Confirm reservation/ }),
  ).toBeDisabled();
  expect(screen.getByLabelText("Full name")).toHaveValue("Asha Rai");
});

test("the day and time of another day are booked, and a day without a table cannot be tapped", async () => {
  // A minute after the tests before this one, which used up the room there is
  // for asking ahead.
  const later = Date.now() + 90_000;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => later);
  // Closed on Mondays, and full for four on Tuesday the 17th.
  server.use(
    http.get("*/api/v1/locations/loc/reservation-times", ({ request }) => {
      const asked = new URL(request.url).searchParams;
      const date = asked.get("date") ?? "";
      const none =
        new Date(`${date}T12:00:00Z`).getUTCDay() === 1 ||
        (date === "2026-03-17" && Number(asked.get("partySize")) >= 4);
      return HttpResponse.json({
        times: none ? [] : [{ startsAt: `${date}T23:00:00Z` }],
      });
    }),
  );
  show();
  const day = (name: string) =>
    screen.getByRole("button", { name: new RegExp(`${name}, 2026`) });
  await waitFor(() => expect(day("March 16th")).toBeDisabled());
  await waitFor(() => expect(day("March 23rd")).toBeDisabled());
  expect(day("March 17th")).toBeEnabled();
  await userEvent.click(day("March 17th"));
  await userEvent.click(await screen.findByRole("button", { name: "6:00 pm" }));
  expect(screen.getByText("2 guests · Tuesday · 6:00 pm")).toBeVisible();

  // Four find that day full: said so, and nothing is picked any more.
  await userEvent.click(screen.getByRole("radio", { name: /^4\s*guests$/ }));
  expect(
    await screen.findByText(
      "No tables are open for 4 guests on Tuesday, March 17. Try another day.",
    ),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: /^Confirm reservation/ }),
  ).toBeDisabled();
  // A day with no table for two has none for four, known without asking.
  expect(day("March 16th")).toBeDisabled();
  await userEvent.click(day("March 18th"));
  expect(day("March 17th")).toBeDisabled();
  clock.mockRestore();
});

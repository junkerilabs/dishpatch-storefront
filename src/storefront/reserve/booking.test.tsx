import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, test, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Booking } from "./booking";

let query = "token=link-1";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
}));
beforeEach(() => {
  query = "token=link-1";
});

const booking = {
  status: "BOOKED",
  cancellable: true,
  partySize: 2,
  startsAt: "2026-03-21T00:00:00Z",
  timeZone: "America/Chicago",
  locationName: "Maple Avenue",
  locationPhone: "+12175550100",
  name: "Asha Rai",
};

test("the guest sees the booking and cancels it after confirming", async () => {
  let cancelled = false;
  server.use(
    http.get("*/api/v1/reservations/links/link-1", () =>
      HttpResponse.json(booking),
    ),
    http.post("*/api/v1/reservations/links/link-1/cancellation", () => {
      cancelled = true;
      return HttpResponse.json({
        ...booking,
        status: "CANCELLED",
        cancellable: false,
      });
    }),
  );
  render(<Booking />);
  expect(
    await screen.findByRole("heading", { name: "Your table is booked" }),
  ).toBeVisible();
  expect(screen.getByText("Friday, March 20 at 7:00 pm")).toBeVisible();
  expect(screen.getByText("2 guests")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Cancel booking" }));
  // Nothing is cancelled until the guest says yes.
  expect(cancelled).toBe(false);
  await userEvent.click(screen.getByRole("button", { name: "Yes, cancel it" }));
  expect(
    await screen.findByRole("heading", { name: "This booking is cancelled" }),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Cancel booking" })).toBeNull();
});

test("once its time has come it says to call the restaurant", async () => {
  server.use(
    http.get("*/api/v1/reservations/links/link-1", () =>
      HttpResponse.json({ ...booking, cancellable: false }),
    ),
  );
  render(<Booking />);
  expect(
    await screen.findByText(/can't be cancelled online anymore/),
  ).toHaveTextContent("call Maple Avenue at (217) 555-0100");
  expect(screen.queryByRole("button", { name: "Cancel booking" })).toBeNull();
});

test("too late to cancel is explained, and the booking is read again", async () => {
  let late = false;
  server.use(
    http.get("*/api/v1/reservations/links/link-1", () =>
      HttpResponse.json({ ...booking, cancellable: !late }),
    ),
    http.post("*/api/v1/reservations/links/link-1/cancellation", () => {
      late = true;
      return HttpResponse.json(
        { code: "RESERVATION_NOT_CANCELLABLE", status: 409 },
        { status: 409 },
      );
    }),
  );
  render(<Booking />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Cancel booking" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Yes, cancel it" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "This booking can't be cancelled online anymore. Please call the restaurant at (217) 555-0100.",
  );
  expect(screen.queryByRole("button", { name: "Cancel booking" })).toBeNull();
});

test("a link that opens nothing, or no link, says so", async () => {
  server.use(
    http.get("*/api/v1/reservations/links/link-1", () =>
      HttpResponse.json({ code: "NOT_FOUND", status: 404 }, { status: 404 }),
    ),
  );
  const { unmount } = render(<Booking />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Booking not found. Use the link in your confirmation email.",
  );
  unmount();
  query = "token=../../orders";
  render(<Booking />);
  expect(screen.getByRole("alert")).toHaveTextContent(/Booking not found/);
});

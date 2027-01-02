import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { StrictMode } from "react";
import { expect, test } from "vitest";
import { server } from "@/api/mock-server";
import { StopOffers } from "./stop-offers";

const open = (address: string) =>
  window.history.replaceState(null, "", address);
const show = () =>
  render(
    <StrictMode>
      <StopOffers restaurant="Momo House" phone="(212) 555-0123" />
    </StrictMode>,
  );

test("opening the link stops the offers at once, and one press undoes it", async () => {
  const asked: string[] = [];
  server.use(
    http.post(
      "*/api/v1/offer-emails/links/:token/:act",
      ({ params: { token, act } }) => {
        asked.push(`${act} ${token}`);
        return HttpResponse.json({
          email: "a***@example.test",
          wanted: act === "restart",
        });
      },
    ),
  );
  open("/offers/stop?token=abc-123&from=mail");
  show();
  expect(
    await screen.findByRole("heading", {
      name: "You’re unsubscribed",
    }),
  ).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent(
    "Momo House won’t send offers to a***@example.test. You’ll still get order emails.",
  );
  // Once, and the token is out of the address.
  expect(asked).toEqual(["stop abc-123"]);
  expect(window.location.search).toBe("?from=mail");

  await userEvent.click(screen.getByRole("button", { name: "Resubscribe" }));
  expect(
    await screen.findByRole("heading", { name: "You’re subscribed" }),
  ).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Unsubscribe" }));
  expect(
    await screen.findByRole("heading", { name: /unsubscribed/ }),
  ).toBeVisible();
  expect(asked).toEqual(["stop abc-123", "restart abc-123", "stop abc-123"]);
});

test("a link nobody was sent says who to call", async () => {
  server.use(
    http.post("*/api/v1/offer-emails/links/:token/stop", () =>
      HttpResponse.json({ code: "NOT_FOUND", status: 404 }, { status: 404 }),
    ),
  );
  open("/offers/stop?token=made-up");
  show();
  expect(await screen.findByText(/call \(212\) 555-0123/)).toBeVisible();
});

test("a failure says You’re still subscribed, and can be tried again", async () => {
  let down = true;
  server.use(
    http.post("*/api/v1/offer-emails/links/:token/stop", () =>
      down
        ? HttpResponse.json({ code: "INTERNAL", status: 500 }, { status: 500 })
        : HttpResponse.json({ email: "a***@example.test", wanted: false }),
    ),
  );
  open("/offers/stop?token=abc");
  show();
  expect(await screen.findByText(/You’re still subscribed/)).toBeVisible();
  down = false;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(
    await screen.findByRole("heading", { name: /unsubscribed/ }),
  ).toBeVisible();
});

test("without a link the page says which one to use, and asks for nothing", async () => {
  open("/offers/stop?token=%3Cscript%3E");
  show();
  expect(await screen.findByText(/Use the unsubscribe link/)).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, test } from "vitest";
import { server } from "@/api/mock-server";
import { ContactForm } from "./contact-form";

const two = [
  { id: "loc-1", name: "Maple Avenue", countryCode: "US" },
  { id: "loc-2", name: "Eastgate", countryCode: "US" },
];
const show = (locations = two) =>
  render(<ContactForm restaurant="Namche Kitchen" locations={locations} />);

async function fill(location?: string) {
  await userEvent.type(screen.getByLabelText("Full name"), "Asha Rai");
  await userEvent.type(screen.getByLabelText("Email"), "asha@example.test");
  await userEvent.selectOptions(
    screen.getByLabelText("What is it about?"),
    "A problem with an order",
  );
  if (location)
    await userEvent.selectOptions(
      screen.getByLabelText("Which location?"),
      location,
    );
  await userEvent.type(
    screen.getByLabelText("Your message"),
    "My order was missing a dish.",
  );
}
const send = () =>
  userEvent.click(screen.getByRole("button", { name: "Send message" }));

test("the subjects are the backend's four, and catering is not one", () => {
  show();
  const subject = screen.getByLabelText("What is it about?");
  expect(
    [...subject.querySelectorAll("option")].map((option) => option.textContent),
  ).toEqual([
    "Choose one",
    "A general question",
    "A problem with an order",
    "Feedback",
    "Something else",
  ]);
  expect(screen.queryByText(/catering|press/i)).toBeNull();
});

test("the message goes to the location picked, and nothing typed is kept", async () => {
  let to: string | undefined;
  let sent: unknown;
  server.use(
    http.post(
      "*/api/v1/locations/:id/contact-messages",
      async ({ request, params }) => {
        to = String(params.id);
        sent = await request.json();
        return HttpResponse.json({ id: "m1" }, { status: 202 });
      },
    ),
  );
  show();
  await fill("Eastgate");
  await send();
  expect(
    await screen.findByRole("heading", {
      name: "Namche Kitchen has your message",
    }),
  ).toBeVisible();
  expect(to).toBe("loc-2");
  expect(sent).toEqual({
    name: "Asha Rai",
    email: "asha@example.test",
    subject: "ORDER_PROBLEM",
    message: "My order was missing a dish.",
  });
  // A new message starts empty.
  await userEvent.click(
    screen.getByRole("button", { name: "Send another message" }),
  );
  expect(screen.getByLabelText("Your message")).toHaveValue("");
  expect(screen.getByLabelText("Full name")).toHaveValue("");
});

test("with one location there is no location question", async () => {
  let to: string | undefined;
  server.use(
    http.post("*/api/v1/locations/:id/contact-messages", ({ params }) => {
      to = String(params.id);
      return HttpResponse.json({ id: "m1" }, { status: 202 });
    }),
  );
  show([two[0]]);
  expect(screen.queryByLabelText("Which location?")).toBeNull();
  await fill();
  await send();
  await screen.findByRole("status");
  expect(to).toBe("loc-1");
});

test("too many messages are explained with when to try again, and every word stays", async () => {
  server.use(
    http.post("*/api/v1/locations/:id/contact-messages", () =>
      HttpResponse.json(
        { code: "RATE_LIMITED", status: 429 },
        { status: 429, headers: { "Retry-After": "300" } },
      ),
    ),
  );
  show();
  await fill("Maple Avenue");
  await send();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Too many messages were sent from here. You can send it again in 5 minutes.",
  );
  expect(screen.getByLabelText("Your message")).toHaveValue(
    "My order was missing a dish.",
  );
  expect(screen.getByLabelText("Full name")).toHaveValue("Asha Rai");
});

test("a refused field says what is wrong beside it", async () => {
  server.use(
    http.post("*/api/v1/locations/:id/contact-messages", () =>
      HttpResponse.json(
        {
          code: "VALIDATION_FAILED",
          status: 400,
          errors: [{ field: "email", message: "must be a well-formed email" }],
        },
        { status: 400 },
      ),
    ),
  );
  show();
  await fill("Maple Avenue");
  await send();
  const email = screen.getByLabelText(/^Email/);
  await expect.poll(() => email.getAttribute("aria-invalid")).toBe("true");
  expect(email).toHaveAccessibleDescription("Enter a valid email address.");
  expect(screen.getByLabelText("Your message")).toHaveValue(
    "My order was missing a dish.",
  );
});

test("a failure on our side keeps the message and asks to send it again", async () => {
  server.use(
    http.post("*/api/v1/locations/:id/contact-messages", () =>
      HttpResponse.json({ status: 503 }, { status: 503 }),
    ),
  );
  show();
  await fill("Maple Avenue");
  await send();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /Your message is still here/,
  );
});

test("a phone number typed the usual way is sent in its full form", async () => {
  let sent: { phone?: string } | undefined;
  server.use(
    http.post(
      "*/api/v1/locations/:id/contact-messages",
      async ({ request }) => {
        sent = (await request.json()) as { phone?: string };
        return HttpResponse.json({ id: "m1" }, { status: 202 });
      },
    ),
  );
  show();
  await fill("Maple Avenue");
  await userEvent.type(
    screen.getByLabelText(/^Phone number/),
    "(217) 555-0123",
  );
  await send();
  await expect.poll(() => sent?.phone).toBe("+12175550123");
});

test("a phone number that is too short is caught before the message is sent", async () => {
  let calls = 0;
  server.use(
    http.post("*/api/v1/locations/:id/contact-messages", () => {
      calls += 1;
      return HttpResponse.json({ id: "m1" }, { status: 202 });
    }),
  );
  show();
  await fill("Maple Avenue");
  const phone = screen.getByLabelText(/^Phone number/);
  await userEvent.type(phone, "484753294");
  await send();
  expect(phone).toHaveAccessibleDescription(
    "That number is too short. Enter the full number with its area code, such as (201) 555-0123.",
  );
  expect(phone).toHaveFocus();
  expect(calls).toBe(0);
});

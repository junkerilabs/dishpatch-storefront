import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { CheckoutForm } from "./checkout-form";

const lines = [{ itemId: "7b7a3a2e-3c0d-4f0e-9a55-0f6f6f0f1a11", quantity: 1 }];

function setup() {
  const onPlaced = vi.fn();
  render(
    <Providers>
      <CheckoutForm locationId="loc" lines={lines} onPlaced={onPlaced} />
    </Providers>,
  );
  return { onPlaced, user: userEvent.setup() };
}

it("shows the form's own errors and sends nothing", async () => {
  const { user } = setup();
  await user.click(screen.getByRole("button", { name: "Place order" }));
  expect(await screen.findByText("Enter your name")).toBeVisible();
  expect(screen.getByLabelText("Email")).toBeInvalid();
});

it("retries under one key, shows a server error on its field, then places the order", async () => {
  const keys: (string | null)[] = [];
  const bodies: unknown[] = [];
  server.use(
    http.post("*/api/v1/locations/loc/orders", async ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      bodies.push(await request.json());
      if (keys.length === 1)
        return HttpResponse.json(
          { code: "UNAVAILABLE", title: "Try again", requestId: "req-9" },
          { status: 503 },
        );
      if (keys.length === 2)
        return HttpResponse.json(
          {
            code: "VALIDATION_FAILED",
            requestId: "req-10",
            errors: [
              { field: "guest.phone", code: "Phone", message: "Not a phone" },
            ],
          },
          { status: 400 },
        );
      return HttpResponse.json({ orderNumber: "A-1" }, { status: 201 });
    }),
  );
  const { user, onPlaced } = setup();
  const submit = screen.getByRole("button", { name: "Place order" });
  await user.type(screen.getByLabelText("Name"), "Asha Rai");
  await user.type(screen.getByLabelText("Email"), "asha@example.com");
  await user.type(screen.getByLabelText("Phone"), "12");

  // The Base UI select, by keyboard, inside a React Hook Form field.
  await user.click(screen.getByLabelText("Payment"));
  await user.click(await screen.findByRole("option", { name: "Card online" }));
  expect(screen.getByLabelText("Payment")).toHaveTextContent("Card online");

  await user.click(submit);
  expect(await screen.findByRole("alert")).toHaveTextContent("req-9");
  await user.click(submit);
  expect(await screen.findByText("Enter a valid phone number.")).toBeVisible();
  await user.clear(screen.getByLabelText("Phone"));
  await user.type(screen.getByLabelText("Phone"), "+12125550123");
  await user.click(submit);
  await vi.waitFor(() =>
    expect(onPlaced).toHaveBeenCalledWith({ orderNumber: "A-1" }),
  );
  expect(keys[0]).toBe(keys[1]);
  expect(keys[2]).not.toBe(keys[0]);
  expect(bodies[2]).toMatchObject({
    paymentMethod: "ONLINE",
    guest: { phone: "+12125550123" },
  });
});

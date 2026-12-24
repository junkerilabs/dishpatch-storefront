import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, it } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { OrderPage } from "./order-page";

it("shows the server's prices for the cart", async () => {
  server.use(
    http.post("*/api/v1/locations/loc/cart-check", async ({ request }) => {
      const { lines } = (await request.json()) as { lines: object[] };
      expect(lines).toEqual([{ itemId: "momo", quantity: 1 }]);
      return HttpResponse.json({
        subtotal: { amount: "1234567.10", currency: "USD" },
      });
    }),
  );
  render(
    <Providers>
      <OrderPage
        config={{ name: "Namche Kitchen" }}
        location={{ id: "loc" }}
        menu={{
          categories: [
            {
              id: "1",
              name: "Momo",
              items: [
                { id: "momo", name: "Momo", price: "12.50", available: true },
                { id: "soup", name: "Thukpa", price: "9.00", available: false },
              ],
            },
          ],
        }}
      />
    </Providers>,
  );
  expect(
    screen.getByRole("button", { name: "Sold out: Thukpa" }),
  ).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Add Momo" }));
  expect(await screen.findByText("$1,234,567.10")).toBeVisible();
});

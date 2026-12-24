import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, it } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { OrdersTable } from "./orders-table";

const orders = [
  { id: "1", orderNumber: "A-1", guestName: "Zoe", status: "PENDING" },
  { id: "2", orderNumber: "A-2", guestName: "Asha", status: "NOT_KNOWN_YET" },
].map((order) => ({ ...order, total: "12.50", currency: "USD" }));

const guests = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[1]?.textContent);

it("sorts, starts an order in a dialog, and handles someone else's change", async () => {
  const sent: (string | null)[] = [];
  let status = "PENDING";
  server.use(
    http.get("*/api/v1/orders", () =>
      HttpResponse.json({ orders: [{ ...orders[0], status }, orders[1]] }),
    ),
    http.get("*/api/v1/orders/1", () =>
      HttpResponse.json(orders[0], { headers: { ETag: `"${sent.length}"` } }),
    ),
    http.patch("*/api/v1/orders/1/status", ({ request }) => {
      sent.push(request.headers.get("If-Match"));
      if (sent.length === 1)
        return HttpResponse.json(
          { code: "PRECONDITION_FAILED", requestId: "req-1" },
          { status: 412 },
        );
      status = "PREPARING";
      return HttpResponse.json({ ...orders[0], status });
    }),
  );
  const user = userEvent.setup();
  render(
    <Providers>
      <OrdersTable />
    </Providers>,
  );

  expect(await screen.findByText("Zoe")).toBeVisible();
  expect(screen.getAllByText("$12.50")).toHaveLength(2);
  expect(screen.getByText("Other")).toBeVisible();
  expect(guests()).toEqual(["Zoe", "Asha"]);
  await user.click(screen.getByRole("button", { name: "Guest" }));
  expect(guests()).toEqual(["Asha", "Zoe"]);

  await user.click(screen.getByRole("button", { name: "Start preparing" }));
  await user.click(await screen.findByRole("button", { name: "Confirm" }));
  const alert = await screen.findByRole("alertdialog");
  expect(alert).toHaveTextContent("Someone else changed this order");
  await user.click(within(alert).getByRole("button", { name: "Reload" }));

  await user.click(
    await screen.findByRole("button", { name: "Start preparing" }),
  );
  await user.click(await screen.findByRole("button", { name: "Confirm" }));
  await waitFor(() => expect(screen.getByText("Preparing")).toBeVisible());
  expect(sent).toEqual(['"0"', '"1"']);
});

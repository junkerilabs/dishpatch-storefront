import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, it } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { AdminApp } from "./admin-app";

it("signs in, then draws the orders chart with the token it was given", async () => {
  const tokens: (string | null)[] = [];
  server.use(
    http.get(
      "*/api/v1/auth/csrf",
      () => new HttpResponse(null, { status: 204 }),
    ),
    http.post("*/api/v1/auth/login", async ({ request }) => {
      const { password } = (await request.json()) as { password: string };
      return password === "right"
        ? HttpResponse.json({ accessToken: "token-1" })
        : HttpResponse.json(
            { code: "X", title: "Wrong password", requestId: "r" },
            { status: 401 },
          );
    }),
    http.get("*/api/v1/orders", () => HttpResponse.json({ orders: [] })),
    http.get("*/api/v1/orders/analytics", ({ request }) => {
      tokens.push(request.headers.get("Authorization"));
      return HttpResponse.json({
        days: [
          { date: "2026-12-22", orders: 14 },
          { date: "2026-12-23", orders: 21 },
        ],
      });
    }),
  );
  const user = userEvent.setup();
  const { container } = render(
    <Providers>
      <AdminApp />
    </Providers>,
  );
  await user.type(screen.getByLabelText("Email"), "owner@example.com");
  await user.type(screen.getByLabelText("Password"), "wrong");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByText("Wrong password")).toBeVisible();
  await user.clear(screen.getByLabelText("Password"));
  await user.type(screen.getByLabelText("Password"), "right");
  await user.click(screen.getByRole("button", { name: "Sign in" }));

  await waitFor(() =>
    expect(container.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(
      2,
    ),
  );
  expect(tokens).toEqual(["Bearer token-1"]);
});

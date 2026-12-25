import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";

// The shell reads the address. In these tests it is the orders screen.
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/orders",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

// Each test is a freshly loaded page with no session in memory.
async function renderAdmin() {
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.resetModules();
  const { Providers } = await import("@/lib/providers");
  const { DashboardProof } = await import("./admin-app");
  const { LiveOrders } = await import("./orders/live-orders");
  const { AdminGate } = await import("./admin-gate");
  return render(
    <Providers>
      <AdminGate
        site={{ restaurant: "Example Kitchen", turnstileSiteKey: undefined }}
      >
        <LiveOrders />
        <DashboardProof />
      </AdminGate>
    </Providers>,
  );
}

const noSessionYet = [
  http.get("*/api/v1/locations", () => HttpResponse.json({ content: [] })),
  http.get("*/api/v1/auth/csrf", () => new HttpResponse(null, { status: 204 })),
  http.post("*/api/v1/auth/refresh", () =>
    HttpResponse.json(
      { code: "UNAUTHENTICATED", requestId: "r" },
      { status: 401 },
    ),
  ),
];

it("tells a guest account the admin is for staff, and loads nothing", async () => {
  let ordersAsked = false;
  server.use(
    ...noSessionYet,
    http.post("*/api/v1/auth/login", () =>
      HttpResponse.json({ accessToken: "guest-token" }),
    ),
    http.get("*/api/v1/me", () =>
      HttpResponse.json({
        email: "customer@demo.example",
        roles: ["CUSTOMER"],
      }),
    ),
    http.get("*/api/v1/orders", () => {
      ordersAsked = true;
      return HttpResponse.json({ orders: [] });
    }),
  );
  const user = userEvent.setup();
  await renderAdmin();
  await user.type(
    await screen.findByLabelText("Email"),
    "customer@demo.example",
  );
  await user.type(screen.getByLabelText("Password"), "right");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(
    await screen.findByRole("heading", {
      name: "This page is for restaurant staff",
    }),
  ).toBeVisible();
  expect(
    screen.getByText(
      "customer@demo.example is a guest account. It can order from Example Kitchen, but it cannot open the admin.",
    ),
  ).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Orders" })).toBeNull();
  expect(ordersAsked).toBe(false);
});

it("signs in, then draws the orders chart with the token it was given", async () => {
  const tokens: (string | null)[] = [];
  server.use(
    ...noSessionYet,
    http.get("*/api/v1/me", () =>
      HttpResponse.json({ email: "owner@demo.example", roles: ["OWNER"] }),
    ),
    http.post("*/api/v1/auth/login", async ({ request }) => {
      const { password } = (await request.json()) as { password: string };
      return password === "right"
        ? HttpResponse.json({ accessToken: "token-1" })
        : HttpResponse.json(
            { code: "INVALID_CREDENTIALS", title: "Invalid", requestId: "r" },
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
  const { container } = await renderAdmin();
  await user.type(await screen.findByLabelText("Email"), "owner@example.com");
  await user.type(screen.getByLabelText("Password"), "wrong");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(
    await screen.findByText(
      "That email and password don’t match. Check both and try again.",
    ),
  ).toBeVisible();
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

it("shows nothing the last person loaded to the next person", async () => {
  let who = "owner";
  server.use(
    ...noSessionYet,
    http.post("*/api/v1/auth/login", () =>
      HttpResponse.json({ accessToken: who }),
    ),
    http.post(
      "*/api/v1/auth/logout",
      () => new HttpResponse(null, { status: 204 }),
    ),
    http.get("*/api/v1/me", () =>
      HttpResponse.json({
        id: who,
        email: `${who}@demo.example`,
        roles: ["OWNER"],
      }),
    ),
    http.get("*/api/v1/orders/analytics", () =>
      HttpResponse.json({ days: [] }),
    ),
    http.get("*/api/v1/orders", async () => {
      // The second person's own orders are slow to arrive.
      if (who === "manager") await new Promise((r) => setTimeout(r, 200));
      return HttpResponse.json({
        orders: [
          {
            id: who,
            orderNumber: "A-1",
            guestName: `Guest of ${who}`,
            status: "PENDING",
          },
        ],
      });
    }),
  );
  const user = userEvent.setup();
  await renderAdmin();
  const signIn = async () => {
    await user.type(await screen.findByLabelText("Email"), "a@demo.example");
    await user.type(screen.getByLabelText("Password"), "right");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
  };
  await signIn();
  expect(await screen.findAllByText("Guest of owner")).not.toHaveLength(0);
  await user.click(screen.getByRole("button", { name: "Sign out" }));
  who = "manager";
  await signIn();
  await screen.findByRole("heading", { name: "Orders" });
  expect(screen.queryByText("Guest of owner")).toBeNull();
  expect(await screen.findAllByText("Guest of manager")).not.toHaveLength(0);
});

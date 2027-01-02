import { readdirSync } from "node:fs";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import {
  closedToOperator,
  homeFor,
  operatorMayUseAdmin,
  operatorOf,
  ownerOnly,
  printersOnly,
  sectionsFor,
} from "../permissions";
import { settingsTabsFor } from "../settings/settings-rules";
import { consoleOrigin } from "./console-origin";
import { endsAtText, timeLeftText } from "./operator-bar";

const address = { pathname: "/admin/operator-access" };
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => address.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace }),
}));

const origin = "https://console.example.com";
const site = {
  restaurant: "Example Kitchen",
  turnstileSiteKey: undefined,
  consoleOrigin: origin,
};

/** The console's window, which opened this one. */
function openedByConsole() {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const opener = frame.contentWindow as Window;
  vi.spyOn(opener, "postMessage").mockImplementation(() => {});
  vi.stubGlobal("opener", opener);
  return (code: string, from = origin) =>
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "dishpatch:operator-access:code", code },
        origin: from,
        source: opener,
      }),
    );
}

function backend(role = "ADMIN") {
  const world = {
    over: false,
    refreshes: 0,
    refunds: [] as (string | null)[],
    publicLocations: 0,
  };
  const live = (request: Request) =>
    !world.over &&
    /^Bearer operator-/.test(request.headers.get("Authorization") ?? "");
  const ended = () =>
    HttpResponse.json(
      { code: "OPERATOR_ACCESS_ENDED", requestId: "r" },
      { status: 401 },
    );
  server.use(
    http.post("*/api/v1/auth/operator-access", async ({ request }) => {
      const { code } = (await request.json()) as { code: string };
      return code === "good"
        ? HttpResponse.json({
            accessToken: "operator-1",
            expiresAt: new Date(Date.now() + 37 * 60_000 + 5_000).toISOString(),
          })
        : HttpResponse.json(
            { code: "INVALID_HANDOVER_CODE", requestId: "r" },
            { status: 422 },
          );
    }),
    http.get("*/api/v1/operator-access", ({ request }) =>
      live(request)
        ? HttpResponse.json({
            operatorName: "Asha Karki",
            role,
            expiresAt: new Date(Date.now() + 37 * 60_000 + 5_000).toISOString(),
          })
        : ended(),
    ),
    http.delete("*/api/v1/operator-access", () => {
      world.over = true;
      return new HttpResponse(null, { status: 204 });
    }),
    http.post("*/api/v1/operator-access/step-up", async ({ request }) => {
      const { code } = (await request.json()) as { code: string };
      return code === "123456"
        ? HttpResponse.json({
            accessToken: "operator-2",
            expiresAt: new Date(Date.now() + 37 * 60_000).toISOString(),
          })
        : HttpResponse.json(
            { code: "INVALID_SECOND_FACTOR_CODE", requestId: "r" },
            { status: 422 },
          );
    }),
    http.post("*/api/v1/orders/:id/refunds", ({ request }) => {
      world.refunds.push(request.headers.get("X-Operator-Reason"));
      return HttpResponse.json({ id: "refund-1" });
    }),
    http.get("*/api/v1/locations", ({ request }) => {
      world.publicLocations += 1;
      return live(request) ? HttpResponse.json({ content: [] }) : ended();
    }),
    http.get("*/api/v1/admin/locations", ({ request }) =>
      live(request)
        ? HttpResponse.json({
            content: [
              { id: "loc-maple", name: "Maple Avenue" },
              { id: "loc-east", name: "Eastgate" },
            ],
          })
        : ended(),
    ),
    http.post("*/api/v1/auth/refresh", () => {
      world.refreshes += 1;
      return HttpResponse.json({ accessToken: "staff-token" });
    }),
    http.get("*/api/v1/me", () =>
      HttpResponse.json({ id: "staff", name: "Pat Owner", roles: ["OWNER"] }),
    ),
  );
  return world;
}

// Each test is a freshly loaded window.
async function show(over: Partial<typeof site> = {}) {
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.resetModules();
  const { Providers } = await import("@/lib/providers");
  const { AdminGate } = await import("../admin-gate");
  const { requestOrderRefund } = await import(
    "@/api/generated/endpoints/refund-controller/refund-controller"
  );
  const view = render(
    <Providers>
      <AdminGate site={{ ...site, ...over }}>
        <h1>Dashboard</h1>
      </AdminGate>
    </Providers>,
  );
  return {
    ...view,
    refund: () => requestOrderRefund("order-1", { amount: "5.00" } as never),
  };
}

const bar = () => screen.findByRole("region", { name: "Operator access" });

beforeEach(() => {
  address.pathname = "/admin/operator-access";
  replace.mockClear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("an operator's window", () => {
  it("opens the admin with the console's code and shows whose session it is", async () => {
    const world = backend();
    const send = openedByConsole();
    await show();
    expect(
      await screen.findByText("Waiting for the console’s code."),
    ).toBeVisible();
    send("good");

    const region = await bar();
    expect(within(region).getByText(/Asha Karki/)).toBeVisible();
    expect(within(region).getByText(/Administrator/)).toBeVisible();
    expect(
      within(region).getByText(
        /^Ends at \d{1,2}:\d{2} [AP]M · 37 minutes left$/,
      ),
    ).toBeVisible();
    expect(
      within(region).getByRole("button", { name: "Leave this restaurant" }),
    ).toBeVisible();
    // From the entry page to the admin's first screen.
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/admin"));
    // The staff session was never asked for.
    expect(world.refreshes).toBe(0);
    expect(screen.queryByLabelText("Password")).toBeNull();
  });

  it("shows the bar around a screen, with the operator in the sidebar and no sign-out", async () => {
    backend();
    const send = openedByConsole();
    // A reload of an operator's window, on some screen of the admin.
    sessionStorage.setItem("dishpatch-operator-window", "1");
    address.pathname = "/admin/orders";
    await show();
    send("good");
    await bar();
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    const sidebar = screen.getByRole("complementary", { name: "Admin" });
    expect(within(sidebar).getByText("Operator")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
    // The activity log is the owner's: no link to it.
    expect(within(sidebar).getByRole("link", { name: "Orders" })).toBeVisible();
    expect(
      within(sidebar).queryByRole("link", { name: "Activity log" }),
    ).toBeNull();
  });

  it("shows the bar on the kitchen screen too, which has no sidebar", async () => {
    backend();
    const send = openedByConsole();
    sessionStorage.setItem("dishpatch-operator-window", "1");
    address.pathname = "/admin/orders/kitchen";
    await show();
    send("good");
    await bar();
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    expect(screen.queryByRole("complementary", { name: "Admin" })).toBeNull();
  });

  it("says that a screen is closed to operators", async () => {
    backend();
    const send = openedByConsole();
    sessionStorage.setItem("dishpatch-operator-window", "1");
    address.pathname = "/admin/activity";
    await show();
    send("good");
    expect(
      await screen.findByText("This screen is closed to operators"),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
  });

  it("tells a used or old code plainly, and sends the operator back to the console", async () => {
    const world = backend();
    const send = openedByConsole();
    await show();
    await screen.findByText("Waiting for the console’s code.");
    send("used");
    expect(
      await screen.findByRole("heading", { name: "That code no longer works" }),
    ).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A code works once, for a minute. This one was used already or is too old. Go back to the console and open this restaurant’s admin again.",
    );
    expect(screen.queryByLabelText("Password")).toBeNull();
    expect(world.refreshes).toBe(0);
  });

  it("takes no code from another origin", async () => {
    backend();
    const send = openedByConsole();
    await show();
    await screen.findByText("Waiting for the console’s code.");
    send("good", "https://console.example.com.evil.test");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByText("Waiting for the console’s code.")).toBeVisible();
    expect(
      screen.queryByRole("region", { name: "Operator access" }),
    ).toBeNull();
  });

  it("takes no code when the site has no console origin set", async () => {
    backend();
    const send = openedByConsole();
    await show({ consoleOrigin: "" });
    expect(
      await screen.findByRole("heading", {
        name: "This site does not take operators",
      }),
    ).toBeVisible();
    send("good", "");
    send("good");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      screen.queryByRole("region", { name: "Operator access" }),
    ).toBeNull();
  });

  it("closes its screens when the session is over, and never shows the staff sign-in", async () => {
    const world = backend();
    const send = openedByConsole();
    sessionStorage.setItem("dishpatch-operator-window", "1");
    address.pathname = "/admin/orders";
    await show();
    send("good");
    await screen.findByRole("heading", { name: "Dashboard" });

    // Ended in the console. The window learns when it is looked at again.
    world.over = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(
      await screen.findByRole("heading", {
        name: "This operator session has ended",
      }),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
    expect(
      screen.queryByRole("region", { name: "Operator access" }),
    ).toBeNull();
    // A staff member is signed in to this site in another tab: their cookie
    // would renew a staff session. It is never asked to.
    expect(screen.queryByLabelText("Password")).toBeNull();
    expect(screen.queryByText("Pat Owner")).toBeNull();
    expect(world.refreshes).toBe(0);
  });

  it("leaves from the bar", async () => {
    const world = backend();
    const send = openedByConsole();
    await show();
    send("good");
    const region = await bar();
    await userEvent.click(
      within(region).getByRole("button", { name: "Leave this restaurant" }),
    );
    expect(
      await screen.findByRole("heading", { name: "You left Example Kitchen" }),
    ).toBeVisible();
    expect(world.over).toBe(true);
    expect(world.refreshes).toBe(0);
  });

  it("says so when leaving failed, and stays inside", async () => {
    backend();
    const send = openedByConsole();
    await show();
    send("good");
    const region = await bar();
    server.use(
      http.delete("*/api/v1/operator-access", () => HttpResponse.error()),
    );
    await userEvent.click(
      within(region).getByRole("button", { name: "Leave this restaurant" }),
    );
    expect(await within(region).findByRole("alert")).toHaveTextContent(
      "Could not leave. You are still inside. Try again.",
    );
  });

  it("asks for a code and a reason before a refund is sent", async () => {
    const world = backend();
    const send = openedByConsole();
    const user = userEvent.setup();
    sessionStorage.setItem("dishpatch-operator-window", "1");
    address.pathname = "/admin/orders";
    const page = await show();
    send("good");
    await screen.findByRole("heading", { name: "Dashboard" });

    const refund = page.refund();
    const dialog = await screen.findByRole("dialog", {
      name: "Enter a code and a reason",
    });
    // Both are needed.
    await user.click(within(dialog).getByRole("button", { name: "Continue" }));
    expect(
      within(dialog).getByText("Enter the 6 digits from your app."),
    ).toBeVisible();
    expect(within(dialog).getByText("Give a reason.")).toBeVisible();
    expect(world.refunds).toEqual([]);

    // A wrong code is said, and the question stays.
    await user.type(
      within(dialog).getByLabelText("Code from your authenticator app"),
      "000000",
    );
    await user.type(within(dialog).getByLabelText("Reason"), "Charged twice");
    await user.click(within(dialog).getByRole("button", { name: "Continue" }));
    expect(
      await within(dialog).findByText(
        /That code is not right, or it was used before/,
      ),
    ).toBeVisible();
    expect(world.refunds).toEqual([]);

    await user.type(
      within(dialog).getByLabelText("Code from your authenticator app"),
      "123456",
    );
    await user.click(within(dialog).getByRole("button", { name: "Continue" }));
    await refund;
    expect(world.refunds).toEqual(["Charged%20twice"]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("sends nothing when the question is cancelled", async () => {
    const world = backend();
    const send = openedByConsole();
    sessionStorage.setItem("dishpatch-operator-window", "1");
    address.pathname = "/admin/orders";
    const page = await show();
    send("good");
    await screen.findByRole("heading", { name: "Dashboard" });
    const refund = page.refund().catch((error: unknown) => error);
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );
    expect(await refund).toMatchObject({ name: "NotSent" });
    expect(world.refunds).toEqual([]);
  });

  it.each(["SUPPORT", "BILLING"])(
    "takes a %s operator from the entry page to the printers",
    async (role) => {
      backend(role);
      const send = openedByConsole();
      await show();
      send("good");
      await bar();
      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith("/admin/settings"),
      );
      expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
    },
  );

  it.each(["SUPPORT", "BILLING"])(
    "gives a %s operator one section, their locations and no opening hours",
    async (role) => {
      const world = backend(role);
      const send = openedByConsole();
      sessionStorage.setItem("dishpatch-operator-window", "1");
      address.pathname = "/admin/settings";
      await show();
      send("good");
      expect(
        await screen.findByRole("heading", { name: "Dashboard" }),
      ).toBeVisible();
      const sidebar = screen.getByRole("complementary", { name: "Admin" });
      const sections = within(sidebar).getByRole("navigation", {
        name: "Sections",
      });
      expect(
        within(sections)
          .getAllByRole("link")
          .map((link) => link.textContent),
      ).toEqual(["Settings"]);
      expect(
        await within(sidebar).findByRole("button", {
          name: /Eastgate.*Switch location/,
        }),
      ).toBeVisible();
      // The list they may read has no hours: nothing says open or closed.
      expect(screen.queryByTestId("open-line")).toBeNull();
      expect(screen.queryByText(/closed/i)).toBeNull();
      // The backend refuses them the public list, so it is never asked for.
      expect(world.publicLocations).toBe(0);
    },
  );

  it.each([
    "/admin/orders",
    "/admin/orders/kitchen",
    "/admin/activity",
    "/admin/nothing-here",
  ])("shows a support operator nothing of %s", async (path) => {
    backend("SUPPORT");
    const send = openedByConsole();
    sessionStorage.setItem("dishpatch-operator-window", "1");
    address.pathname = path;
    await show();
    send("good");
    expect(
      await screen.findByText("Your operator role opens only the printers"),
    ).toBeVisible();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Restaurant admin",
    );
    expect(
      screen.getByRole("link", { name: "Go to the printers" }),
    ).toHaveAttribute("href", "/admin/settings");
    expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
  });

  it("tells an operator whose role this build does not know", async () => {
    backend("AUDITOR");
    const send = openedByConsole();
    await show();
    send("good");
    await bar();
    expect(
      await screen.findByText("Your operator role does not open the admin"),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Dashboard" })).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("a staff window", () => {
  it("restores the staff session and takes no code, whatever is sent to it", async () => {
    const world = backend();
    const send = openedByConsole();
    address.pathname = "/admin/orders";
    await show();
    send("good");
    expect(
      await screen.findByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    expect(world.refreshes).toBe(1);
    expect(screen.getByText("Pat Owner")).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeVisible();
    expect(
      screen.queryByRole("region", { name: "Operator access" }),
    ).toBeNull();
    expect(sessionStorage.getItem("dishpatch-operator-window")).toBeNull();
  });
});

describe("what an operator may open", () => {
  const operator = {
    id: "operator-access",
    name: "Asha Karki",
    roles: ["OWNER"],
    operator: "ADMIN",
  } as ProfileResponse;
  const owner = { id: "o", roles: ["OWNER"] } as ProfileResponse;

  it("is the owner's admin without the activity log", () => {
    expect(operatorOf(operator)).toBe("ADMIN");
    expect(operatorOf(owner)).toBeUndefined();
    expect(sectionsFor(owner).map((section) => section.id)).toContain(
      "activity",
    );
    expect(sectionsFor(operator).map((section) => section.id)).toEqual([
      "dashboard",
      "orders",
      "menu",
      "customers",
      "promos",
      "automaticEmails",
      "reviews",
      "reports",
      "payments",
      "website",
      "settings",
    ]);
  });

  it("closes the activity log, the team, a person's sign-in, chat agents and a new location, and no more", () => {
    for (const path of [
      "/admin/account",
      "/admin/activity",
      "/admin/connect",
      "/admin/settings/team/user-1",
      "/admin/settings/locations/new",
    ]) {
      expect(closedToOperator(operator, path), path).toBe(true);
      expect(closedToOperator(owner, path), path).toBe(false);
    }
    for (const path of [
      "/admin",
      "/admin/orders/kitchen",
      "/admin/payments",
      "/admin/payments/flagged",
      // Open since the backend's KAN-409.
      "/admin/payments/payouts/po_1",
      "/admin/payments/stripe",
      "/admin/settings",
    ])
      expect(closedToOperator(operator, path), path).toBe(false);
  });

  it("leaves connecting an existing Stripe account to the owner", () => {
    expect(ownerOnly.connectExistingAccount(owner)).toBe(true);
    expect(ownerOnly.connectExistingAccount(operator)).toBe(false);
  });

  it("leaves the team and security tabs out of Settings", () => {
    const ids = (profile: ProfileResponse) =>
      settingsTabsFor(profile).map((tab) => tab.id);
    expect(ids(owner)).toEqual(expect.arrayContaining(["team", "security"]));
    expect(ids(operator)).toEqual([
      "location",
      "delivery",
      "printers",
      "emails",
      "fees",
      "plan",
    ]);
  });
});

describe("what a support or billing operator may open", () => {
  const as = (role: string) =>
    ({
      id: "operator-access",
      name: "Asha Karki",
      roles: ["OWNER"],
      operator: role,
    }) as ProfileResponse;
  /** Every page of the admin, from its folders, with an id where one goes. */
  const pages = readdirSync("src/app/admin", { recursive: true })
    .map(String)
    .filter((file) => /(^|\/)page\.tsx$/.test(file))
    .map((file) =>
      `/admin/${file}`
        .replace(/\/page\.tsx$/, "")
        .replace("/(signed-in)", "")
        .replace(/\[[^\]]+\]/g, "some-id"),
    );

  it.each(["SUPPORT", "BILLING"])("is the printers, for %s", (role) => {
    const operator = as(role);
    expect(operatorMayUseAdmin(role as never)).toBe(true);
    expect(printersOnly(operator)).toBe(true);
    expect(homeFor(operator)).toBe("/admin/settings");
    expect(sectionsFor(operator).map((section) => section.id)).toEqual([
      "settings",
    ]);
    expect(settingsTabsFor(operator).map((tab) => tab.id)).toEqual([
      "printers",
    ]);
    expect(pages.length).toBeGreaterThan(30);
    expect(pages.filter((page) => !closedToOperator(operator, page))).toEqual([
      "/admin/settings",
    ]);
  });

  it("does not touch an administrator or the restaurant's own people", () => {
    expect(printersOnly(as("ADMIN"))).toBe(false);
    for (const role of ["STAFF", "MANAGER", "OWNER"])
      expect(printersOnly({ roles: [role] } as ProfileResponse)).toBe(false);
    expect(printersOnly(undefined)).toBe(false);
  });

  it("is nothing for a role this build does not know", () => {
    expect(operatorMayUseAdmin("AUDITOR" as never)).toBe(false);
    expect(operatorMayUseAdmin("toString" as never)).toBe(false);
    // Were it shown a screen all the same, it would be the printers.
    expect(closedToOperator(as("AUDITOR"), "/admin/orders")).toBe(true);
  });
});

describe("the console origin setting", () => {
  it("is one https origin, as a browser writes it", () => {
    expect(consoleOrigin("https://console.example.com")).toBe(
      "https://console.example.com",
    );
    expect(consoleOrigin("https://Console.Example.com:443")).toBe(
      "https://console.example.com",
    );
    expect(consoleOrigin("https://console.example.com:8443")).toBe(
      "https://console.example.com:8443",
    );
    expect(consoleOrigin("http://localhost:3200")).toBe(
      "http://localhost:3200",
    );
    expect(consoleOrigin("http://console.localhost:3200")).toBe(
      "http://console.localhost:3200",
    );
  });

  it("is nothing when unset or not one origin, so no code is taken", () => {
    for (const value of [
      undefined,
      "",
      "*",
      "null",
      "console.example.com",
      "https://console.example.com/",
      "https://console.example.com/path",
      "https://a.example.com https://b.example.com",
      "https://*.example.com",
      "https://user@console.example.com",
      "http://console.example.com",
      "javascript://console.example.com",
    ])
      expect(consoleOrigin(value), String(value)).toBe("");
  });
});

describe("the bar's words", () => {
  it("counts down in whole minutes", () => {
    const now = Date.parse("2026-12-28T15:00:00Z");
    const at = (ms: number) => new Date(now + ms).toISOString();
    expect(timeLeftText(at(37 * 60_000 + 5_000), now)).toBe("37 minutes left");
    expect(timeLeftText(at(60_000), now)).toBe("1 minute left");
    expect(timeLeftText(at(59_000), now)).toBe("Less than a minute left");
    expect(timeLeftText("not a date", now)).toBe("Less than a minute left");
    expect(endsAtText("not a date")).toBe("");
  });
});

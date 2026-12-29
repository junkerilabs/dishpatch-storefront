import { HttpResponse, http } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { server } from "./mock-server";

// The session lives in module state, as it does in a tab. Each test is a
// freshly loaded page.
async function loadPage() {
  vi.resetModules();
  const session = await import("./session");
  const { listOrders } = await import(
    "./generated/endpoints/order-controller/order-controller"
  );
  const { renderHook } = await import("@testing-library/react");
  const state = renderHook(() => session.useSession());
  return { ...session, listOrders, state: () => state.result.current };
}

/** A backend where access tokens can run out and the cookie can be withdrawn. */
function backend() {
  const calls = { refresh: 0, orders: [] as (string | null)[] };
  const world = {
    cookie: true,
    token: "token-1",
    roles: ["OWNER"],
    calls,
    /** The access token runs out; the next refresh gives `next`. */
    expire(next: string) {
      world.token = next;
    },
  };
  const unauthenticated = () =>
    HttpResponse.json(
      { code: "UNAUTHENTICATED", requestId: "r" },
      { status: 401 },
    );
  const authorized = (request: Request) =>
    request.headers.get("Authorization") === `Bearer ${world.token}`;
  server.use(
    http.get(
      "*/api/v1/auth/csrf",
      () => new HttpResponse(null, { status: 204 }),
    ),
    http.post("*/api/v1/auth/login", () =>
      HttpResponse.json({ accessToken: world.token }),
    ),
    http.post("*/api/v1/auth/refresh", async () => {
      calls.refresh += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return world.cookie
        ? HttpResponse.json({ accessToken: world.token })
        : unauthenticated();
    }),
    http.post(
      "*/api/v1/auth/logout",
      () => new HttpResponse(null, { status: 204 }),
    ),
    http.get("*/api/v1/me", ({ request }) =>
      authorized(request)
        ? HttpResponse.json({ email: "a@demo.example", roles: world.roles })
        : unauthenticated(),
    ),
    http.get("*/api/v1/orders", ({ request }) => {
      calls.orders.push(request.headers.get("Authorization"));
      return authorized(request)
        ? HttpResponse.json({ orders: [] })
        : unauthenticated();
    }),
  );
  return world;
}

const credentials = { email: "owner@demo.example", password: "right" };

beforeEach(() => {
  // One tab at a time here. Two tabs are tested in a real browser.
  vi.stubGlobal("BroadcastChannel", undefined);
  localStorage.clear();
  sessionStorage.clear();
});

it("keeps the token out of storage and cookies", async () => {
  const world = backend();
  world.token = "secret-access-token";
  const page = await loadPage();
  await page.signIn(credentials);
  expect(page.state()).toMatchObject({ status: "signedIn" });
  const readable = JSON.stringify([
    { ...localStorage },
    { ...sessionStorage },
    document.cookie,
  ]);
  expect(readable).not.toContain("secret-access-token");
  expect(localStorage).toHaveLength(0);
  expect(sessionStorage).toHaveLength(0);
});

it("stays signed in after a reload, through the refresh cookie alone", async () => {
  const world = backend();
  const page = await loadPage();
  expect(page.state()).toEqual({ status: "loading" });
  await page.restoreSession();
  expect(page.state()).toMatchObject({
    status: "signedIn",
    profile: { roles: ["OWNER"] },
  });
  expect(world.calls.refresh).toBe(1);
});

it("is signed out after a reload when there is no cookie", async () => {
  backend().cookie = false;
  const page = await loadPage();
  await page.restoreSession();
  expect(page.state()).toEqual({ status: "signedOut", ended: false });
});

it("renews once on a 401 and sends the request again", async () => {
  const world = backend();
  const page = await loadPage();
  await page.signIn(credentials);
  world.expire("token-2");
  const response = await page.listOrders();
  expect(response.status).toBe(200);
  expect(world.calls.orders).toEqual(["Bearer token-1", "Bearer token-2"]);
  expect(world.calls.refresh).toBe(1);
});

it("shares one renewal between requests that fail together", async () => {
  const world = backend();
  const page = await loadPage();
  await page.signIn(credentials);
  world.expire("token-2");
  const responses = await Promise.all([
    page.listOrders(),
    page.listOrders(),
    page.listOrders(),
  ]);
  expect(responses.map(({ status }) => status)).toEqual([200, 200, 200]);
  expect(world.calls.refresh).toBe(1);
});

it("ends the session when the renewal fails", async () => {
  const world = backend();
  const page = await loadPage();
  await page.signIn(credentials);
  world.expire("token-2");
  world.cookie = false;
  await expect(page.listOrders()).rejects.toMatchObject({ status: 401 });
  expect(page.state()).toEqual({ status: "signedOut", ended: true });
});

it("ends the session on a second 401, and does not try a third time", async () => {
  const world = backend();
  const page = await loadPage();
  await page.signIn(credentials);
  // The account was disabled: a renewed token is refused as well.
  world.expire("never-accepted");
  server.use(
    http.post("*/api/v1/auth/refresh", () =>
      HttpResponse.json({ accessToken: "still-refused" }),
    ),
  );
  await expect(page.listOrders()).rejects.toMatchObject({ status: 401 });
  expect(world.calls.orders).toHaveLength(2);
  expect(page.state()).toEqual({ status: "signedOut", ended: true });
});

it("reads the roles again after a renewal", async () => {
  const world = backend();
  const page = await loadPage();
  await page.signIn(credentials);
  world.roles = ["STAFF"];
  world.expire("token-2");
  await page.listOrders();
  await vi.waitFor(() =>
    expect(page.state()).toMatchObject({ profile: { roles: ["STAFF"] } }),
  );
});

it("signs out and forgets the token", async () => {
  const world = backend();
  const page = await loadPage();
  await page.signIn(credentials);
  await page.signOut();
  expect(page.state()).toEqual({ status: "signedOut", ended: false });
  world.cookie = false;
  await expect(page.listOrders()).rejects.toMatchObject({ status: 401 });
  expect(world.calls.orders[0]).toBeNull();
});

it("stays signed in, and says so, when the backend could not be told", async () => {
  backend();
  const page = await loadPage();
  await page.signIn(credentials);
  server.use(http.post("*/api/v1/auth/logout", () => HttpResponse.error()));
  await expect(page.signOut()).rejects.toThrow();
  expect(page.state()).toMatchObject({ status: "signedIn" });
});

const refusesLapsedTokens = (world: ReturnType<typeof backend>) =>
  http.post("*/api/v1/auth/logout", ({ request }) =>
    request.headers.get("Authorization") === `Bearer ${world.token}`
      ? new HttpResponse(null, { status: 204 })
      : HttpResponse.json(
          { code: "UNAUTHENTICATED", requestId: "r" },
          { status: 401 },
        ),
  );

it("renews a lapsed token to sign out, instead of taking the 401 for an answer", async () => {
  const world = backend();
  server.use(refusesLapsedTokens(world));
  const page = await loadPage();
  await page.signIn(credentials);
  world.expire("token-2");
  await page.signOut();
  expect(world.calls.refresh).toBe(1);
  expect(page.state()).toEqual({ status: "signedOut", ended: false });
});

it("counts as signed out when the backend refuses the cookie itself", async () => {
  const world = backend();
  server.use(refusesLapsedTokens(world));
  const page = await loadPage();
  await page.signIn(credentials);
  world.expire("token-2");
  world.cookie = false;
  await page.signOut();
  expect(page.state()).toEqual({ status: "signedOut", ended: false });
});

it("stays signed in when the sign-out got a 401 and the renewal could not be asked", async () => {
  const world = backend();
  server.use(
    refusesLapsedTokens(world),
    http.post("*/api/v1/auth/refresh", () => HttpResponse.error()),
  );
  const page = await loadPage();
  await page.signIn(credentials);
  world.expire("token-2");
  await expect(page.signOut()).rejects.toMatchObject({ status: 401 });
  expect(page.state()).toMatchObject({ status: "signedIn" });
});

it("keeps the session when a renewal could not be asked", async () => {
  const world = backend();
  const page = await loadPage();
  await page.signIn(credentials);
  world.expire("token-2");
  server.use(http.post("*/api/v1/auth/refresh", () => HttpResponse.error()));
  await expect(page.listOrders()).rejects.toMatchObject({ status: 401 });
  expect(page.state()).toMatchObject({ status: "signedIn" });
});

it("does not sign back in when a renewal finishes after sign-out", async () => {
  const world = backend();
  const page = await loadPage();
  await page.signIn(credentials);
  world.expire("token-2");
  // A request starts a renewal, and the person signs out before it answers.
  const request = page.listOrders().catch((error: unknown) => error);
  await page.signOut();
  await request;
  expect(page.state()).toEqual({ status: "signedOut", ended: false });
  world.calls.orders.length = 0;
  await page.listOrders().catch(() => {});
  expect(world.calls.orders[0]).toBeNull();
});

it("renews and repeats sign-out-everywhere when its token has lapsed", async () => {
  const world = backend();
  const seen: (string | null)[] = [];
  server.use(
    http.post("*/api/v1/auth/logout-all", ({ request }) => {
      seen.push(request.headers.get("Authorization"));
      return request.headers.get("Authorization") === `Bearer ${world.token}`
        ? new HttpResponse(null, { status: 204 })
        : HttpResponse.json(
            { code: "UNAUTHENTICATED", requestId: "r" },
            { status: 401 },
          );
    }),
  );
  const page = await loadPage();
  await page.signIn(credentials);
  world.expire("token-2");
  await page.signOut(true);
  expect(seen).toEqual(["Bearer token-1", "Bearer token-2"]);
  expect(page.state()).toEqual({ status: "signedOut", ended: false });
});

it("does not repeat a request as the person who signed in meanwhile", async () => {
  const world = backend();
  const page = await loadPage();
  await page.signIn(credentials);
  world.expire("token-2");
  // The first person's request starts a renewal. Before it is repeated,
  // someone else signs in on this browser.
  const request = page.listOrders().catch((error: unknown) => error);
  await page.signIn({ email: "manager@demo.example", password: "right" });
  expect(await request).toMatchObject({ status: 401 });
  expect(world.calls.orders).toEqual(["Bearer token-1"]);
});

it("does not let an old refusal stand in for a later sign-out", async () => {
  const world = backend();
  const page = await loadPage();
  // An earlier session ended with the cookie refused.
  await page.signIn(credentials);
  world.expire("token-2");
  world.cookie = false;
  await page.listOrders().catch(() => {});
  expect(page.state()).toEqual({ status: "signedOut", ended: true });
  // A new session, and its sign-out cannot reach the backend.
  world.cookie = true;
  await page.signIn(credentials);
  server.use(http.post("*/api/v1/auth/logout", () => HttpResponse.error()));
  await expect(page.signOut()).rejects.toThrow();
  expect(page.state()).toMatchObject({ status: "signedIn" });
});

it("swaps the token when a code app is turned on, and keeps the codes nowhere", async () => {
  const world = backend();
  const page = await loadPage();
  await page.signIn(credentials);
  server.use(
    http.post("*/api/v1/me/authenticator/confirmation", async ({ request }) => {
      expect(await request.json()).toEqual({ code: "123456" });
      // The backend ends every earlier session, this one's token included.
      world.token = "token-new";
      return HttpResponse.json({
        accessToken: "token-new",
        recoveryCodes: ["AAAAA-BBBBB"],
      });
    }),
  );
  expect(await page.turnOnCodeApp("123456")).toEqual(["AAAAA-BBBBB"]);
  await page.listOrders();
  expect(world.calls.orders).toEqual(["Bearer token-new"]);
  expect(world.calls.refresh).toBe(0);
  expect(
    JSON.stringify([page.state(), { ...localStorage }, { ...sessionStorage }]),
  ).not.toContain("AAAAA-BBBBB");
});

it("says that a code app is needed, from the sign-in and from a renewal", async () => {
  const world = backend();
  const page = await loadPage();
  await page.signIn(credentials);
  expect(page.state()).not.toHaveProperty("codeAppNeeded");
  // The owner asks a code of everyone while this person is working.
  server.use(
    http.post("*/api/v1/auth/refresh", () =>
      HttpResponse.json({
        accessToken: world.token,
        secondFactorSetupRequired: true,
      }),
    ),
  );
  world.expire("token-2");
  await page.listOrders();
  await vi.waitFor(() =>
    expect(page.state()).toMatchObject({ codeAppNeeded: true }),
  );
});

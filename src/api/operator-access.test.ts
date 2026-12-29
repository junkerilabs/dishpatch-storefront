import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { server } from "./mock-server";

const consoleOrigin = "https://console.example.com";
/** How long the backend's session lasts. An hour, unless a test says less. */
let lifetimeMs = 3_600_000;
/** The operator's role, as the backend names it. */
let role: string | undefined = "ADMIN";
const inAnHour = () => new Date(Date.now() + lifetimeMs).toISOString();

/** The window that opened this one: the console, or something else. */
function openedBy() {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const opener = frame.contentWindow as Window;
  const said = vi.spyOn(opener, "postMessage").mockImplementation(() => {});
  vi.stubGlobal("opener", opener);
  return { opener, said };
}

/** A message arriving at this window, as the browser reports it. */
function arrives(
  data: unknown,
  from: { origin: string; source: Window | null },
) {
  window.dispatchEvent(new MessageEvent("message", { data, ...from }));
}

const codeFrom = (code: string) => ({
  type: "dishpatch:operator-access:code",
  code,
});

/** A backend with one operator session, and what it was sent. */
function backend() {
  const world = {
    token: "operator-1",
    over: false,
    fresh: false,
    takeOvers: [] as { code: string; authorization: string | null }[],
    orders: [] as (string | null)[],
    refunds: [] as { authorization: string | null; reason: string | null }[],
    refreshes: 0,
    stepUps: [] as string[],
    left: 0,
  };
  const ended = () =>
    HttpResponse.json(
      { code: "OPERATOR_ACCESS_ENDED", requestId: "r" },
      { status: 401 },
    );
  const mine = (request: Request) =>
    !world.over &&
    request.headers.get("Authorization") === `Bearer ${world.token}`;
  server.use(
    http.post("*/api/v1/auth/operator-access", async ({ request }) => {
      const { code } = (await request.json()) as { code: string };
      world.takeOvers.push({
        code,
        authorization: request.headers.get("Authorization"),
      });
      return code === "good"
        ? HttpResponse.json({
            accessToken: world.token,
            tokenType: "Bearer",
            expiresAt: inAnHour(),
          })
        : HttpResponse.json(
            { code: "INVALID_HANDOVER_CODE", requestId: "r" },
            { status: 422 },
          );
    }),
    http.get("*/api/v1/operator-access", ({ request }) =>
      mine(request)
        ? HttpResponse.json({
            operatorName: "Asha Karki",
            role,
            expiresAt: inAnHour(),
          })
        : ended(),
    ),
    http.delete("*/api/v1/operator-access", ({ request }) => {
      if (!mine(request)) return ended();
      world.left += 1;
      world.over = true;
      return new HttpResponse(null, { status: 204 });
    }),
    http.post("*/api/v1/operator-access/step-up", async ({ request }) => {
      if (!mine(request)) return ended();
      const { code } = (await request.json()) as { code: string };
      world.stepUps.push(code);
      if (code !== "123456")
        return HttpResponse.json(
          { code: "INVALID_SECOND_FACTOR_CODE", requestId: "r" },
          { status: 422 },
        );
      world.token = `operator-${world.stepUps.length + 1}`;
      world.fresh = true;
      return HttpResponse.json({
        accessToken: world.token,
        tokenType: "Bearer",
        expiresAt: inAnHour(),
      });
    }),
    http.get("*/api/v1/orders", ({ request }) => {
      world.orders.push(request.headers.get("Authorization"));
      return mine(request) ? HttpResponse.json({ content: [] }) : ended();
    }),
    http.post("*/api/v1/orders/:id/refunds", ({ request }) => {
      if (!mine(request)) return ended();
      if (!world.fresh)
        return HttpResponse.json(
          { code: "STEP_UP_REQUIRED", requestId: "r" },
          { status: 403 },
        );
      world.refunds.push({
        authorization: request.headers.get("Authorization"),
        reason: request.headers.get("X-Operator-Reason"),
      });
      return HttpResponse.json({ id: "refund-1", status: "SUCCEEDED" });
    }),
    http.post("*/api/v1/auth/refresh", () => {
      world.refreshes += 1;
      return HttpResponse.json({ accessToken: "staff-token" });
    }),
    http.get("*/api/v1/me", () =>
      HttpResponse.json({ id: "staff", roles: ["OWNER"] }),
    ),
  );
  return world;
}

// The operator's session lives in module state, as it does in a window.
// Each test is a freshly loaded page.
async function loadPage() {
  vi.resetModules();
  const access = await import("./operator-access");
  const session = await import("./session");
  const http = await import("./http");
  const { listOrders } = await import(
    "./generated/endpoints/order-controller/order-controller"
  );
  const { requestOrderRefund } = await import(
    "./generated/endpoints/refund-controller/refund-controller"
  );
  const { act, renderHook } = await import("@testing-library/react");
  const state = renderHook(() => ({
    access: access.useOperatorAccess(),
    session: session.useSession(),
    question: access.useOperatorQuestion(),
  }));
  return {
    ...access,
    // What the window shows changes at once: let React draw it.
    openOperatorAccess: (origin: string) =>
      act(() => access.openOperatorAccess(origin)),
    act,
    session,
    http,
    listOrders,
    refund: () =>
      requestOrderRefund("order-1", { amount: "5.00" } as never, {
        "Idempotency-Key": "key-1",
      }),
    state: () => state.result.current,
  };
}

/** An operator who came in from the console with a good code. */
async function inside() {
  const world = backend();
  const { opener } = openedBy();
  const page = await loadPage();
  page.openOperatorAccess(consoleOrigin);
  arrives(codeFrom("good"), { origin: consoleOrigin, source: opener });
  await vi.waitFor(() => expect(page.state().access.status).toBe("active"));
  return { world, page, opener };
}

const stored = () =>
  JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);

beforeEach(() => {
  lifetimeMs = 3_600_000;
  role = "ADMIN";
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.replaceChildren();
});

it("asks the console for a code at its exact origin, and takes the code it sends", async () => {
  const world = backend();
  const { opener, said } = openedBy();
  const page = await loadPage();
  page.openOperatorAccess(consoleOrigin);
  expect(page.state().access).toEqual({ status: "opening" });
  // Addressed to the console's origin, so no other opener can read it.
  expect(said).toHaveBeenCalledExactlyOnceWith(
    { type: "dishpatch:operator-access:ready" },
    consoleOrigin,
  );

  arrives(codeFrom("good"), { origin: consoleOrigin, source: opener });
  await vi.waitFor(() =>
    expect(page.state().access).toMatchObject({
      status: "active",
      operatorName: "Asha Karki",
      role: "ADMIN",
    }),
  );
  // The code is traded without an Authorization header.
  expect(world.takeOvers).toEqual([{ code: "good", authorization: null }]);
  // The screens see the operator as the person.
  expect(page.state().session).toMatchObject({
    status: "signedIn",
    profile: { name: "Asha Karki", roles: ["OWNER"], operator: "ADMIN" },
  });
});

it("lets nobody in when the backend names no role", async () => {
  role = undefined;
  backend();
  const { opener } = openedBy();
  const page = await loadPage();
  page.openOperatorAccess(consoleOrigin);
  arrives(codeFrom("good"), { origin: consoleOrigin, source: opener });
  await vi.waitFor(() =>
    expect(page.state().access).toEqual({ status: "refused", why: "failed" }),
  );
  expect(page.state().session).toMatchObject({ status: "signedOut" });
});

it("closes the screens when the backend stops naming a role", async () => {
  const { page } = await inside();
  role = undefined;
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.waitFor(() =>
    expect(page.state().access).toEqual({ status: "ended", left: false }),
  );
});

it("takes no code from another origin, however close its name", async () => {
  const world = backend();
  const { opener } = openedBy();
  const page = await loadPage();
  page.openOperatorAccess(consoleOrigin);
  for (const origin of [
    "https://console.example.com.evil.test",
    "https://evil.test",
    "http://console.example.com",
    "https://console.example.com:8443",
    "https://CONSOLE.example.com",
    "https://sub.console.example.com",
    "null",
    "",
  ])
    arrives(codeFrom("good"), { origin, source: opener });
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(world.takeOvers).toEqual([]);
  expect(page.state().access).toEqual({ status: "opening" });
});

it("takes no code from a window that is not the one that opened it", async () => {
  const world = backend();
  openedBy();
  const other = document.createElement("iframe");
  document.body.append(other);
  const page = await loadPage();
  page.openOperatorAccess(consoleOrigin);
  arrives(codeFrom("good"), {
    origin: consoleOrigin,
    source: other.contentWindow,
  });
  arrives(codeFrom("good"), { origin: consoleOrigin, source: null });
  arrives(codeFrom("good"), { origin: consoleOrigin, source: window });
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(world.takeOvers).toEqual([]);
});

it("ignores a message that is not a code", async () => {
  const world = backend();
  const { opener } = openedBy();
  const page = await loadPage();
  page.openOperatorAccess(consoleOrigin);
  const from = { origin: consoleOrigin, source: opener };
  for (const data of [
    "good",
    null,
    { type: "something-else", code: "good" },
    { type: "dishpatch:operator-access:code" },
    { type: "dishpatch:operator-access:code", code: 42 },
    { type: "dishpatch:operator-access:code", code: "" },
    { type: "dishpatch:operator-access:code", code: "x".repeat(101) },
  ])
    arrives(data, from);
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(world.takeOvers).toEqual([]);
});

it("takes one code a window: a second one is not sent on", async () => {
  const world = backend();
  const { opener } = openedBy();
  const page = await loadPage();
  page.openOperatorAccess(consoleOrigin);
  const from = { origin: consoleOrigin, source: opener };
  arrives(codeFrom("good"), from);
  arrives(codeFrom("good"), from);
  await vi.waitFor(() => expect(page.state().access.status).toBe("active"));
  expect(world.takeOvers).toHaveLength(1);
});

it("takes no code at all without the setting", async () => {
  const world = backend();
  const { opener, said } = openedBy();
  const listening = vi.spyOn(window, "addEventListener");
  const page = await loadPage();
  page.openOperatorAccess("");
  expect(page.state().access).toEqual({ status: "refused", why: "notSetUp" });
  expect(said).not.toHaveBeenCalled();
  expect(listening).not.toHaveBeenCalledWith("message", expect.anything());
  arrives(codeFrom("good"), { origin: "", source: opener });
  arrives(codeFrom("good"), { origin: consoleOrigin, source: opener });
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(world.takeOvers).toEqual([]);
});

it("takes no code in a window that nothing opened", async () => {
  backend();
  vi.stubGlobal("opener", null);
  const page = await loadPage();
  page.openOperatorAccess(consoleOrigin);
  expect(page.state().access).toEqual({ status: "refused", why: "notOpened" });
});

it("says so when the code was used already or is too old", async () => {
  backend();
  const { opener } = openedBy();
  const page = await loadPage();
  page.openOperatorAccess(consoleOrigin);
  arrives(codeFrom("used"), { origin: consoleOrigin, source: opener });
  await vi.waitFor(() =>
    expect(page.state().access).toEqual({
      status: "refused",
      why: "codeRefused",
    }),
  );
  // Nobody is shown, and nothing asks for a staff session instead.
  expect(page.state().session).toEqual({ status: "signedOut" });
  await page.listOrders().catch(() => {});
  expect(page.state().access.status).toBe("refused");
});

it("stops waiting when the console sends nothing for a minute", async () => {
  vi.useFakeTimers();
  const world = backend();
  const { opener } = openedBy();
  const page = await loadPage();
  page.openOperatorAccess(consoleOrigin);
  page.act(() => vi.advanceTimersByTime(60_000));
  expect(page.state().access).toEqual({ status: "refused", why: "noCode" });
  // Too late now.
  arrives(codeFrom("good"), { origin: consoleOrigin, source: opener });
  await vi.advanceTimersByTimeAsync(50);
  expect(world.takeOvers).toEqual([]);
});

it("keeps the code and the token out of browser storage and the address", async () => {
  const { world } = await inside();
  expect(stored()).not.toContain("good");
  expect(stored()).not.toContain(world.token);
  // All that is kept is a mark that this window was an operator's.
  expect({ ...sessionStorage }).toEqual({ "dishpatch-operator-window": "1" });
  expect({ ...localStorage }).toEqual({});
  expect(location.href).toBe("http://demo.localhost:3000/");
  expect(document.cookie).not.toContain(world.token);
});

it("sends the operator's token and never a staff token from another tab", async () => {
  const spoken: unknown[] = [];
  class Channel {
    static last: Channel | undefined;
    onmessage: ((event: { data: unknown }) => void) | undefined;
    constructor() {
      Channel.last = this;
    }
    postMessage(message: unknown) {
      spoken.push(message);
    }
  }
  vi.stubGlobal("BroadcastChannel", Channel);
  const { world, page } = await inside();
  // A staff member signs in, renews and signs out in other tabs of the site.
  for (const data of [
    { type: "token", token: "staff-token", signIn: true },
    { type: "token", token: "staff-token-2", signIn: false },
    { type: "signedOut" },
  ])
    Channel.last?.onmessage?.({ data });
  // Nothing here offers a staff token to this window either.
  page.http.setAccessToken("staff-token");
  await page.listOrders();
  expect(world.orders).toEqual(["Bearer operator-1"]);
  expect(page.state().access.status).toBe("active");
  expect(page.state().session).toMatchObject({
    profile: { operator: "ADMIN" },
  });
  // And the operator's token is told to no other tab.
  expect(spoken).toEqual([]);
});

it("ends on a 401 without renewing with the staff cookie or falling back to staff", async () => {
  const { world, page } = await inside();
  world.over = true;
  await expect(page.listOrders()).rejects.toMatchObject({
    status: 401,
    code: "OPERATOR_ACCESS_ENDED",
  });
  expect(page.state().access).toEqual({ status: "ended", left: false });
  expect(page.state().session).toEqual({ status: "signedOut" });
  expect(world.refreshes).toBe(0);

  // Nothing brings a staff session into this window afterwards.
  await page.session.restoreSession();
  expect(await page.session.renewSession()).toBe(false);
  page.http.setAccessToken("staff-token");
  world.orders.length = 0;
  await page.listOrders().catch(() => {});
  expect(world.orders).toEqual([null]);
  expect(world.refreshes).toBe(0);
  expect(page.state().session).toEqual({ status: "signedOut" });
});

it("ends when its time is up, without waiting to be told", async () => {
  lifetimeMs = 300;
  const { world, page } = await inside();
  await vi.waitFor(() =>
    expect(page.state().access).toEqual({ status: "ended", left: false }),
  );
  expect(page.state().session).toEqual({ status: "signedOut" });
  // The token is forgotten: nothing is sent with it afterwards.
  await page.listOrders().catch(() => {});
  expect(world.orders).toEqual([null]);
});

it("learns that the session was ended in the console when the window is looked at again", async () => {
  const { world, page } = await inside();
  world.over = true;
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.waitFor(() =>
    expect(page.state().access).toEqual({ status: "ended", left: false }),
  );
});

it("leaves: the backend is told, and the window shows nobody", async () => {
  const { world, page } = await inside();
  await page.leaveOperatorAccess();
  expect(world.left).toBe(1);
  expect(page.state().access).toEqual({ status: "ended", left: true });
  expect(page.state().session).toEqual({ status: "signedOut" });
});

it("stays inside when leaving could not reach the backend", async () => {
  const { page } = await inside();
  server.use(
    http.delete("*/api/v1/operator-access", () => HttpResponse.error()),
  );
  await expect(page.leaveOperatorAccess()).rejects.toThrow();
  expect(page.state().access.status).toBe("active");
});

it("asks for a code and a reason before a refund, and sends the reason encoded", async () => {
  const { world, page } = await inside();
  const refund = page.refund();
  await vi.waitFor(() =>
    expect(page.state().question).toMatchObject({ needsCode: true }),
  );
  // Nothing is sent while the question is open.
  expect(world.refunds).toEqual([]);
  expect(world.stepUps).toEqual([]);

  const reason = "Guest was charged twice – café “Namche”, 100% back";
  await page.answerOperatorQuestion({ code: "123456", reason });
  await refund;
  expect(world.stepUps).toEqual(["123456"]);
  // The new token from the second step replaces the earlier one.
  expect(world.refunds).toEqual([
    {
      authorization: "Bearer operator-2",
      reason: encodeURIComponent(reason),
    },
  ]);
  expect(page.state().question).toBeUndefined();
});

it("asks only for a reason while the last code is still fresh", async () => {
  const { world, page } = await inside();
  const first = page.refund();
  await vi.waitFor(() => expect(page.state().question).toBeDefined());
  await page.answerOperatorQuestion({ code: "123456", reason: "First" });
  await first;

  const second = page.refund();
  await vi.waitFor(() =>
    expect(page.state().question).toMatchObject({ needsCode: false }),
  );
  await page.answerOperatorQuestion({ reason: "  Second,\n on two lines " });
  await second;
  expect(world.stepUps).toEqual(["123456"]);
  // One line, as a header must be.
  expect(world.refunds[1]?.reason).toBe(
    encodeURIComponent("Second, on two lines"),
  );
});

it("asks for a new code when the backend no longer counts the last one as fresh", async () => {
  const { world, page } = await inside();
  const first = page.refund();
  await vi.waitFor(() => expect(page.state().question).toBeDefined());
  await page.answerOperatorQuestion({ code: "123456", reason: "First" });
  await first;

  // Five minutes passed on the backend's clock, not yet on this window's.
  world.fresh = false;
  const second = page.refund();
  await vi.waitFor(() =>
    expect(page.state().question).toMatchObject({ needsCode: false }),
  );
  await page.answerOperatorQuestion({ reason: "Second" });
  // Refused with STEP_UP_REQUIRED: asked again, with the reason kept.
  await vi.waitFor(() =>
    expect(page.state().question).toEqual(
      expect.objectContaining({ needsCode: true, reason: "Second" }),
    ),
  );
  await page.answerOperatorQuestion({ code: "123456", reason: "Second" });
  await second;
  expect(world.refunds).toHaveLength(2);
  expect(world.refunds[1]?.reason).toBe("Second");
});

it("keeps the question open on a wrong code and sends nothing", async () => {
  const { world, page } = await inside();
  const refund = page.refund();
  await vi.waitFor(() => expect(page.state().question).toBeDefined());
  await expect(
    page.answerOperatorQuestion({ code: "000000", reason: "Why" }),
  ).rejects.toMatchObject({ status: 422 });
  expect(page.state().question).toMatchObject({ needsCode: true });
  expect(world.refunds).toEqual([]);
  await page.answerOperatorQuestion({ code: "123456", reason: "Why" });
  await refund;
  expect(world.refunds).toHaveLength(1);
});

it("sends nothing when the operator closes the question", async () => {
  const { world, page } = await inside();
  const refund = page.refund();
  await vi.waitFor(() => expect(page.state().question).toBeDefined());
  page.dismissOperatorQuestion();
  await expect(refund).rejects.toBeInstanceOf(page.http.NotSent);
  expect(world.refunds).toEqual([]);
  expect(world.stepUps).toEqual([]);
  expect(page.state().question).toBeUndefined();
});

it("asks one question at a time", async () => {
  const { world, page } = await inside();
  const first = page.refund();
  const second = page.refund();
  await vi.waitFor(() => expect(page.state().question).toBeDefined());
  await page.answerOperatorQuestion({ code: "123456", reason: "First" });
  await first;
  // The code just entered counts for the change that was waiting.
  await vi.waitFor(() =>
    expect(page.state().question).toMatchObject({ needsCode: false }),
  );
  await page.answerOperatorQuestion({ reason: "Second" });
  await second;
  expect(world.refunds.map((sent) => sent.reason)).toEqual(["First", "Second"]);
});

it("drops an open question when the session ends", async () => {
  const { world, page } = await inside();
  const refund = page.refund();
  await vi.waitFor(() => expect(page.state().question).toBeDefined());
  world.over = true;
  await page.listOrders().catch(() => {});
  await expect(refund).rejects.toBeInstanceOf(page.http.NotSent);
  expect(page.state().question).toBeUndefined();
});

it("knows which changes need a code and a reason", async () => {
  const { needsCodeAndReason } = await loadPage();
  const id = "00000000-0000-4000-8000-000000000001";
  for (const [method, url] of [
    ["POST", `/api/v1/orders/${id}/refunds`],
    ["PATCH", `/api/v1/orders/${id}/status`],
    ["DELETE", `/api/v1/admin/customer-accounts/${id}`],
    ["DELETE", `/api/v1/admin/locations/${id}/announcements/${id}`],
    ["DELETE", `/api/v1/admin/locations/${id}/delivery-zones/${id}`],
    ["DELETE", `/api/v1/admin/locations/${id}/reservation-blocks/${id}`],
    ["DELETE", `/api/v1/locations/${id}/reviews/${id}`],
    ["DELETE", `/api/v1/locations/${id}/printers/${id}`],
    ["POST", `/api/v1/locations/${id}/printers/${id}/broker-login`],
    ["POST", `/api/v1/admin/locations/${id}/payments/onboarding`],
    ["POST", `/api/v1/coupons/${id}/archive`],
    ["POST", `/api/v1/menu/categories/${id}/archive`],
    ["POST", `/api/v1/menu/items/${id}/archive?force=true`],
    ["POST", `/api/v1/menu/modifier-groups/${id}/archive`],
    ["POST", `/api/v1/menu/modifier-groups/${id}/choices/${id}/archive`],
  ])
    expect(needsCodeAndReason(method, url), `${method} ${url}`).toBe(true);
  for (const [method, url] of [
    ["POST", `/api/v1/orders/${id}/refunds/quote`],
    ["GET", `/api/v1/orders/${id}/refunds`],
    ["POST", `/api/v1/locations/${id}/printers`],
    ["POST", `/api/v1/locations/${id}/printers/${id}/claim`],
    ["POST", `/api/v1/locations/${id}/printers/${id}/test-print`],
    ["PUT", `/api/v1/locations/${id}/printer-settings`],
    ["PATCH", `/api/v1/orders/${id}/requested-time`],
    ["POST", `/api/v1/orders/${id}/receipt-emails`],
    ["POST", `/api/v1/menu/items/${id}/restore`],
    ["PUT", `/api/v1/admin/locations/${id}/delivery-zones/${id}`],
    ["GET", `/api/v1/admin/locations/${id}/payments/account`],
    ["GET", `/api/v1/admin/locations/${id}/payments/payouts`],
    ["POST", "/api/v1/operator-access/step-up"],
    ["DELETE", "/api/v1/operator-access"],
  ])
    expect(needsCodeAndReason(method, url), `${method} ${url}`).toBe(false);
});

it("leaves a staff window as it was", async () => {
  const world = backend();
  const page = await loadPage();
  expect(page.http.isOperatorWindow()).toBe(false);
  expect(page.wasOperatorWindow()).toBe(false);
  await page.session.restoreSession();
  expect(world.refreshes).toBe(1);
  expect(page.state().session).toMatchObject({ status: "signedIn" });
  expect(page.state().access).toEqual({ status: "none" });
});

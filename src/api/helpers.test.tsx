import { renderHook } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { useForm } from "react-hook-form";
import { afterEach, expect, it, vi } from "vitest";
import { enumLabel, formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { nextCursor, nextPage } from "@/lib/paging";
import { canRetry } from "@/lib/providers";
import { applyFieldErrors } from "./form-errors";
import { getClientConfig } from "./generated/endpoints/client-config-controller/client-config-controller";
import {
  getOrder,
  listOrders,
} from "./generated/endpoints/order-controller/order-controller";
import { ApiProblem, setServerHeaders } from "./http";
import { useIdempotencyKey } from "./idempotency";
import { server } from "./mock-server";

function refusal(status: number, headers: Record<string, string> = {}) {
  return new ApiProblem(
    { code: "X", requestId: "r" },
    new Response(null, { status, headers }),
  );
}

afterEach(() => {
  setServerHeaders(undefined);
  vi.unstubAllGlobals();
});

it("keeps one key for a retry and makes a new one for a new order", () => {
  const { result } = renderHook(() => useIdempotencyKey());
  const order = { lines: [{ itemId: "a", quantity: 1 }] };
  const first = result.current.keyFor(order);
  expect(first).toMatch(/^[0-9a-f-]{36}$/);
  expect(result.current.keyFor({ ...order })).toBe(first);
  expect(result.current.keyFor({ lines: [] })).not.toBe(first);

  const second = result.current.keyFor(order);
  result.current.done();
  // The same dishes again, after the first order went through.
  expect(result.current.keyFor(order)).not.toBe(second);
});

it("reads Retry-After as seconds or as a date", () => {
  expect(refusal(429, { "Retry-After": "30" }).retryAfter).toBe(30);
  const inAMinute = new Date(Date.now() + 60_000).toUTCString();
  const fromDate = refusal(503, { "Retry-After": inAMinute }).retryAfter ?? 0;
  expect(fromDate).toBeGreaterThan(55);
  expect(fromDate).toBeLessThanOrEqual(60);
  expect(refusal(429).retryAfter).toBeUndefined();
  expect(refusal(429, { "Retry-After": "soon" }).retryAfter).toBeUndefined();
});

it("retries a busy backend only after a short wait it asked for", () => {
  expect(canRetry(refusal(429, { "Retry-After": "2" }))).toBe(true);
  expect(canRetry(refusal(429, { "Retry-After": "60" }))).toBe(false);
  expect(canRetry(refusal(429))).toBe(false);
  expect(canRetry(refusal(503, { "Retry-After": "1" }))).toBe(true);
  expect(canRetry(refusal(500))).toBe(true);
  expect(canRetry(refusal(412))).toBe(false);
  expect(canRetry(new TypeError("Failed to fetch"))).toBe(true);
});

it("marks a 412 as changed by someone else", () => {
  expect(refusal(412).isStale).toBe(true);
  expect(refusal(409).isStale).toBe(false);
});

it("takes the request id from the header when the body is not problem JSON", async () => {
  server.use(
    http.get("*/api/v1/client-config", () =>
      HttpResponse.text("Bad gateway", {
        status: 502,
        headers: { "X-Request-Id": "req-7" },
      }),
    ),
  );
  const error = await getClientConfig().catch((thrown: unknown) => thrown);
  expect(error).toMatchObject({ status: 502, requestId: "req-7", errors: [] });
});

it("puts field errors on the form's own fields", () => {
  const { result } = renderHook(() =>
    useForm({ defaultValues: { guest: { phone: "" }, note: "" } }),
  );
  const error = new ApiProblem(
    {
      code: "VALIDATION_FAILED",
      requestId: "r",
      errors: [
        { field: "guest.phone", code: "Phone", message: "Not a phone" },
        { code: "X", message: "No field named" },
      ],
    },
    new Response(null, { status: 400 }),
  );
  applyFieldErrors(error, result.current.setError);
  expect(result.current.getFieldState("guest.phone").error?.message).toBe(
    "Not a phone",
  );
  expect(result.current.getFieldState("note").error).toBeUndefined();
});

it("names the restaurant on calls made from the server", async () => {
  // jsdom has a window, so load the module again as the server would.
  vi.stubGlobal("window", undefined);
  vi.stubEnv("API_ORIGIN", "http://backend.test");
  vi.resetModules();
  const http_ = await import("./http");
  http_.setAccessToken("browser-only");
  http_.setServerHeaders(async () => ({ "X-Tenant": "demo" }));
  let seen: Request | undefined;
  server.use(
    http.get("http://backend.test/api/v1/orders", ({ request }) => {
      seen = request;
      return HttpResponse.json({});
    }),
  );
  await http_.apiFetch("/api/v1/orders");
  expect(seen?.headers.get("X-Tenant")).toBe("demo");
  expect(seen?.headers.get("Authorization")).toBeNull();
  vi.unstubAllEnvs();
});

it("handles a response with nothing in it", async () => {
  server.use(http.get("*/api/v1/orders", () => HttpResponse.json({})));
  const { data } = await listOrders();
  expect(data.orders ?? []).toEqual([]);
  expect(nextCursor(data)).toBeUndefined();
  expect(formatMoney({})).toBe("");
  expect(formatDate(undefined, undefined)).toBe("");
});

it("formats money and dates without arithmetic", () => {
  expect(formatMoney({ amount: "1234.50", currency: "USD" })).toBe("$1,234.50");
  expect(formatDate("2026-12-18T14:05:00.000Z", "America/New_York")).toBe(
    "Dec 18, 2026, 9:05 AM",
  );
  expect(formatDate("not a date", "America/New_York")).toBe("");
});

it("shows a status it does not know as Other", () => {
  const labels = { PENDING: "New", PREPARING: "Preparing" };
  expect(enumLabel("PENDING", labels)).toBe("New");
  expect(enumLabel("ON_THE_MOON", labels)).toBe("Other");
  expect(enumLabel(undefined, labels)).toBe("Other");
});

it("pages by number and by cursor", () => {
  const page = { size: 50, totalElements: 120, totalPages: 3 };
  expect(nextPage({ ...page, number: 0 })).toBe(1);
  expect(nextPage({ ...page, number: 2 })).toBeUndefined();
  expect(nextPage(undefined)).toBeUndefined();
  expect(nextCursor({ nextCursor: "abc" })).toBe("abc");
  expect(nextCursor({ next: "def" })).toBe("def");
  expect(nextCursor({ nextCursor: "" })).toBeUndefined();
});

it("fetches the CSRF cookie before a guest's first change, and sends it back", async () => {
  const seen: (string | null)[] = [];
  let asked = 0;
  server.use(
    http.get("*/api/v1/auth/csrf", () => {
      asked += 1;
      // biome-ignore lint/suspicious/noDocumentCookie: the backend sets it so
      document.cookie = "XSRF-TOKEN=csrf-9";
      return new HttpResponse(null, { status: 204 });
    }),
    http.post("*/api/v1/locations/loc/cart-check", ({ request }) => {
      seen.push(request.headers.get("X-XSRF-TOKEN"));
      return HttpResponse.json({});
    }),
  );
  // biome-ignore lint/suspicious/noDocumentCookie: start with no cookie
  document.cookie = "XSRF-TOKEN=; Max-Age=0";
  expect(document.cookie).not.toContain("XSRF-TOKEN");
  vi.resetModules();
  const { checkCart } = await import(
    "./generated/endpoints/cart-controller/cart-controller"
  );
  const cart = { fulfillment: "PICKUP" as const, lines: [] };
  await Promise.all([checkCart("loc", cart), checkCart("loc", cart)]);
  await checkCart("loc", cart);
  expect(asked).toBe(1);
  expect(seen).toEqual(["csrf-9", "csrf-9", "csrf-9"]);
});

it("sends no call whose address climbs out of its place", async () => {
  let sent = 0;
  server.use(
    http.get("*/api/v1/*", () => {
      sent += 1;
      return HttpResponse.json({});
    }),
  );
  for (const id of ["../users/me", "..", "%2e%2e/users/me"])
    await expect(getOrder(id)).rejects.toThrow("not valid");
  expect(sent).toBe(0);
  await getOrder("order-1");
  expect(sent).toBe(1);
});

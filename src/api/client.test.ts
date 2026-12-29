import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { placeOrder } from "./generated/endpoints/checkout-controller/checkout-controller";
import {
  getPlaceOrderMockHandler,
  getPlaceOrderResponseMock,
} from "./generated/endpoints/checkout-controller/checkout-controller.msw";
import * as mocks from "./generated/endpoints/index.msw";
import {
  changeOrderStatus,
  getOrder,
  listOrders,
} from "./generated/endpoints/order-controller/order-controller";
import type { PlaceOrderRequest } from "./generated/model";
import { PlaceOrderBody } from "./generated/zod/checkout-controller/checkout-controller.zod";
import { ApiProblem, setAccessToken } from "./http";
import { server } from "./mock-server";

const id = "7b7a3a2e-3c0d-4f0e-9a55-0f6f6f0f1a11";
const order: PlaceOrderRequest = {
  fulfillment: "PICKUP",
  paymentMethod: "CASH_ON_PICKUP",
  lines: [{ itemId: id, quantity: 2 }],
};

function problem(status: number, code: string, extra = {}) {
  return HttpResponse.json(
    { code, status, title: "Refused", requestId: "req-1", ...extra },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}

afterEach(() => setAccessToken(undefined));

describe("the client generated from the real OpenAPI file", () => {
  it("has a mock handler for every operation in the file", async () => {
    const spec = await import("../../openapi/dishpatch.json");
    const operations = Object.values(spec.default.paths).flatMap((path) =>
      Object.keys(path),
    );
    const handlers = Object.values(mocks).flatMap((value) =>
      typeof value === "function" && /ControllerMock$/.test(value.name)
        ? (value as () => unknown[])()
        : [],
    );
    expect(handlers).toHaveLength(operations.length);
  });

  it("places an order with the Idempotency-Key header", async () => {
    let seen: Request | undefined;
    server.use(
      getPlaceOrderMockHandler(({ request }) => {
        seen = request;
        return getPlaceOrderResponseMock({ orderNumber: "A-1" });
      }),
    );
    const response = await placeOrder(id, order, { "Idempotency-Key": "key" });
    expect(response.status).toBe(201);
    expect(response.data.orderNumber).toBe("A-1");
    expect(seen?.headers.get("Idempotency-Key")).toBe("key");
    expect(seen?.headers.get("Content-Type")).toBe("application/json");
  });

  it("sends a request as a guest without the token, and keeps it for the next one", async () => {
    setAccessToken("token");
    const sent: (string | null)[] = [];
    server.use(
      getPlaceOrderMockHandler(({ request }) => {
        sent.push(request.headers.get("Authorization"));
        return getPlaceOrderResponseMock();
      }),
    );
    await placeOrder(id, order, {}, { asGuest: true });
    await placeOrder(id, order);
    expect(sent).toEqual([null, "Bearer token"]);
  });

  it("reads an ETag and sends it back in If-Match, with the token", async () => {
    setAccessToken("token");
    let seen: Request | undefined;
    server.use(
      http.get("*/api/v1/orders/:orderId", () =>
        HttpResponse.json({ id }, { headers: { ETag: '"7"' } }),
      ),
      http.patch("*/api/v1/orders/:orderId/status", ({ request }) => {
        seen = request;
        return HttpResponse.json({ id, status: "PREPARING" });
      }),
    );
    const etag = (await getOrder(id)).headers.get("ETag") ?? "";
    await changeOrderStatus(id, { status: "PREPARING" }, { "If-Match": etag });
    expect(seen?.headers.get("If-Match")).toBe('"7"');
    expect(seen?.headers.get("Authorization")).toBe("Bearer token");
  });

  it("sends the CSRF cookie back in its header on a change", async () => {
    // biome-ignore lint/suspicious/noDocumentCookie: the backend sets it so
    document.cookie = "XSRF-TOKEN=csrf-1";
    let seen: Request | undefined;
    server.use(
      getPlaceOrderMockHandler(({ request }) => {
        seen = request;
        return getPlaceOrderResponseMock();
      }),
    );
    await placeOrder(id, order);
    expect(seen?.headers.get("X-XSRF-TOKEN")).toBe("csrf-1");
  });

  it.each([
    ["__Host-XSRF-TOKEN=new", "new"],
    ["XSRF-TOKEN=old; __Host-XSRF-TOKEN=new", "new"],
    ["__Host-XSRF-TOKEN=new; XSRF-TOKEN=old", "new"],
    ["theme=dark; XSRF-TOKEN=old", "old"],
  ])("reads the CSRF token from %s", async (cookies, token) => {
    const cookie = vi
      .spyOn(Document.prototype, "cookie", "get")
      .mockReturnValue(cookies);
    let seen: Request | undefined;
    server.use(
      getPlaceOrderMockHandler(({ request }) => {
        seen = request;
        return getPlaceOrderResponseMock();
      }),
    );
    await placeOrder(id, order);
    cookie.mockRestore();
    expect(seen?.headers.get("X-XSRF-TOKEN")).toBe(token);
  });

  it("sends a change again when the CSRF cookie shows only after a refusal", async () => {
    // Safari lets the page see a new cookie a moment after the answer.
    const cookie = vi
      .spyOn(Document.prototype, "cookie", "get")
      .mockReturnValue("");
    const seen: (string | null)[] = [];
    server.use(
      http.post("*/api/v1/locations/:locationId/orders", ({ request }) => {
        seen.push(request.headers.get("X-XSRF-TOKEN"));
        if (seen.length > 1)
          return HttpResponse.json(getPlaceOrderResponseMock(), {
            status: 201,
          });
        cookie.mockReturnValue("XSRF-TOKEN=late");
        return problem(403, "FORBIDDEN");
      }),
    );
    const response = await placeOrder(id, order);
    cookie.mockRestore();
    expect(response.status).toBe(201);
    expect(seen).toEqual([null, "late"]);
  });

  it("turns problem JSON into an error with its code and fields", async () => {
    server.use(
      http.patch("*/api/v1/orders/:orderId/status", () =>
        problem(412, "PRECONDITION_FAILED", {
          errors: [{ field: "status", code: "X", message: "No" }],
        }),
      ),
    );
    const error = await changeOrderStatus(id, { status: "READY" }).catch(
      (thrown: unknown) => thrown,
    );
    expect(error).toBeInstanceOf(ApiProblem);
    expect(error).toMatchObject({
      status: 412,
      code: "PRECONDITION_FAILED",
      requestId: "req-1",
      errors: [{ field: "status" }],
    });
  });

  it("builds query strings", async () => {
    let url = "";
    server.use(
      http.get("*/api/v1/orders", ({ request }) => {
        url = request.url;
        return HttpResponse.json({ orders: [] });
      }),
    );
    await listOrders({ status: "PENDING", size: 50 });
    expect(new URL(url).search).toBe("?status=PENDING&size=50");
  });

  it("validates a request with the generated Zod schema", () => {
    expect(PlaceOrderBody.safeParse(order).success).toBe(true);
    for (const wrong of [
      { ...order, lines: [] },
      { ...order, paymentMethod: "CHEQUE" },
      { ...order, lines: [{ itemId: "not-a-uuid" }] },
    ])
      expect(PlaceOrderBody.safeParse(wrong).success).toBe(false);
  });
});

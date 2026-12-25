// A stand-in backend with the contract's own rules: tenant, CSRF, bearer
// token, Idempotency-Key, ETag and If-Match. Node 26 runs this file as it is.
import { createServer } from "node:http";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;
const usd = (amount: string) => ({ amount, currency: "USD" });
const items = [
  { id: uuid(1), name: "Chicken momo", price: "12.50", available: true },
  { id: uuid(2), name: "Thukpa", price: "14.00", available: false },
];
const seedOrders = () =>
  [
    ["A-101", "Zoe", "PENDING"],
    ["A-102", "Asha", "CONFIRMED"],
    ["A-103", "Milan", "A_STATUS_ADDED_LATER"],
  ].map(([orderNumber, guestName, status], index) => ({
    id: uuid(100 + index),
    orderNumber,
    guestName,
    status,
    total: "12.50",
    currency: "USD",
    version: 1,
  }));
let orders = seedOrders();

// Two restaurants, one of them also on its own domain, and a suspended one.
const tenants: Record<string, { name: string; dish: string }> = {
  demo: { name: "Namche Kitchen", dish: "Chicken momo" },
  lotus: { name: "Lotus Thai", dish: "Pad see ew" },
};
const domains: Record<string, string> = { "order.lotus.test": "lotus" };
const tokens: Record<string, string> = { demo: "token-1", lotus: "token-2" };
let lastHeaders: object = {};
const placed = new Map<string, { body: string; order: object }>();

createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  const { pathname } = new URL(request.url ?? "/", "http://api");
  const route = `${request.method} ${pathname.replace("/api/v1", "")}`;
  const header = (name: string) => request.headers[name]?.toString();
  const send = (status: number, data?: object, headers = {}) =>
    response
      .writeHead(status, { "Content-Type": "application/json", ...headers })
      .end(data && JSON.stringify(data));
  const refuse = (status: number, code: string, errors?: object[]) =>
    send(
      status,
      { code, status, title: code, requestId: "req-e2e", errors },
      { "Content-Type": "application/problem+json" },
    );

  if (route === "GET /health") return send(200, {});
  // Not in the contract: each browser test starts from the same orders.
  if (route === "POST /test/reset") {
    orders = seedOrders();
    placed.clear();
    return send(204);
  }
  // Not in the contract: lets a test see what the backend was sent.
  if (route === "GET /test/seen") return send(200, lastHeaders);
  lastHeaders = request.headers;

  // As the backend does: the header first, then the site's own domain.
  const slug =
    header("x-tenant") ??
    domains[(header("x-forwarded-host") ?? "").replace(/:\d+$/, "")];
  if (!slug) return refuse(400, "TENANT_REQUIRED");
  if (slug === "closed") return refuse(403, "TENANT_SUSPENDED");
  const tenant = tenants[slug];
  if (!tenant) return refuse(404, "TENANT_NOT_FOUND");

  if (route === "GET /client-config")
    return send(200, {
      name: tenant.name,
      branding: { brandColor: "#c2380f" },
      features: { botProtection: false },
    });
  if (route === "GET /locations")
    return send(200, { content: [{ id: uuid(9), name: "Downtown" }] });
  if (route === `GET /locations/${uuid(9)}/menu`)
    return send(200, {
      categories: [
        {
          id: uuid(8),
          name: "Mains",
          items: [{ ...items[0], name: tenant.dish }, items[1]],
        },
      ],
    });
  if (route === "GET /auth/csrf")
    return send(204, undefined, { "Set-Cookie": "XSRF-TOKEN=csrf-1; Path=/" });

  if (route === `POST /locations/${uuid(9)}/cart-check`) {
    const [{ quantity }] = JSON.parse(body).lines;
    const total = usd(["12.50", "25.00"][quantity - 1] ?? "0.00");
    const [{ id: itemId, name: itemName }] = items;
    return send(200, {
      lines: [{ itemId, itemName, quantity, lineTotal: total }],
      subtotal: total,
    });
  }
  if (route === `POST /locations/${uuid(9)}/orders`) {
    const key = header("idempotency-key");
    if (!key) return refuse(400, "IDEMPOTENCY_KEY_REQUIRED");
    const earlier = placed.get(key);
    if (earlier)
      return earlier.body === body
        ? send(201, earlier.order, { "Idempotent-Replayed": "true" })
        : refuse(422, "IDEMPOTENCY_KEY_REUSED");
    if (!/^\+\d{8,}$/.test(JSON.parse(body).guest.phone))
      return refuse(400, "VALIDATION_FAILED", [
        { field: "guest.phone", code: "Phone", message: "Not a phone number" },
      ]);
    const order = { id: uuid(500), orderNumber: "A-200", payment: "CASH_DUE" };
    placed.set(key, { body, order });
    return send(201, order);
  }

  if (route === "POST /auth/login") {
    if (header("x-xsrf-token") !== "csrf-1") return refuse(403, "FORBIDDEN");
    return JSON.parse(body).password === "right"
      ? send(200, { accessToken: tokens[slug], tokenType: "Bearer" })
      : refuse(401, "INVALID_CREDENTIALS");
  }
  const token = header("authorization")?.replace("Bearer ", "");
  if (!token || !Object.values(tokens).includes(token))
    return refuse(401, "UNAUTHENTICATED");
  if (token !== tokens[slug]) return refuse(403, "TENANT_MISMATCH");
  if (route === "GET /orders") return send(200, { orders });
  if (route === "GET /orders/analytics")
    return send(200, {
      days: [
        { date: "2026-12-22", orders: 14 },
        { date: "2026-12-23", orders: 21 },
      ],
    });

  const order = orders.find(({ id }) => pathname.includes(id));
  if (!order) return refuse(404, "NOT_FOUND");
  const etag = `"${order.version}"`;
  if (request.method === "GET") return send(200, order, { ETag: etag });
  if (!header("if-match")) return refuse(428, "PRECONDITION_REQUIRED");
  if (header("if-match") !== etag) return refuse(412, "PRECONDITION_FAILED");
  order.status = JSON.parse(body).status;
  order.version += 1;
  return send(200, order, { ETag: `"${order.version}"` });
}).listen(4010);

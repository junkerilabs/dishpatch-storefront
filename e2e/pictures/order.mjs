// Places one order for later as a guest. Local copies only.
const base = process.env.BASE,
  id = process.env.LOCATION;
if (!/localhost/.test(base)) throw new Error("local only");
let cookie = "";
const call = async (method, path, body, headers = {}) => {
  const res = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      cookie,
      ...headers,
    },
    body: body && JSON.stringify(body),
  });
  for (const c of res.headers.getSetCookie()) {
    const [kv] = c.split(";");
    const n = kv.split("=")[0];
    cookie = [
      ...cookie.split("; ").filter((x) => x && !x.startsWith(`${n}=`)),
      kv,
    ].join("; ");
  }
  const text = await res.text();
  if (!res.ok)
    throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 600)}`);
  return text ? JSON.parse(text) : undefined;
};
await call("GET", "/auth/csrf");
const token = /XSRF-TOKEN=([^;]+)/.exec(cookie)?.[1] ?? "";
const menu = await call("GET", `/locations/${id}/menu`);
const item = menu.categories
  .flatMap((c) => c.items ?? [])
  .find((i) => i.available && !i.modifierGroups?.length);
const order = await call(
  "POST",
  `/locations/${id}/orders`,
  {
    fulfillment: "PICKUP",
    lines: [{ itemId: item.id, quantity: 1 }],
    paymentMethod: "CASH_ON_PICKUP",
    requestedTime: process.env.AT,
    guest: {
      name: "Noor A.",
      email: "noor@example.test",
      phone: "+12175550123",
    },
  },
  {
    "X-XSRF-TOKEN": decodeURIComponent(token),
    "Idempotency-Key": crypto.randomUUID(),
    "X-Turnstile-Token": "XXXX.DUMMY.TOKEN.XXXX",
  },
);
console.log(order.id ?? order.orderId);

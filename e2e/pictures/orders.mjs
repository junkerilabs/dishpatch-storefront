import fs from "node:fs";

const base = process.env.BASE || "http://demo.localhost:3200",
  pw = process.env.PW;
const client = () => {
  const jar = {};
  return async (m, p, b, more = {}) => {
    const h = {
      ...(b ? { "Content-Type": "application/json" } : {}),
      ...more,
      Cookie: Object.entries(jar)
        .map(([k, v]) => `${k}=${v}`)
        .join("; "),
    };
    const x = jar["__Host-XSRF-TOKEN"] || jar["XSRF-TOKEN"];
    if (x) h["X-XSRF-TOKEN"] = decodeURIComponent(x);
    const r = await fetch(base + "/api/v1" + p, {
      method: m,
      headers: h,
      body: b && JSON.stringify(b),
    });
    for (const c of r.headers.getSetCookie()) {
      const [k, v] = c.split(";")[0].split(/=(.*)/s);
      jar[k] = v;
    }
    const t = await r.text();
    let j;
    try {
      j = t && JSON.parse(t);
    } catch {
      j = t;
    }
    if (!r.ok)
      console.log(
        "!!",
        m,
        p.replace(/[0-9a-f-]{36}/g, "…"),
        r.status,
        j.code,
        JSON.stringify(j.errors ?? j.detail).slice(0, 300),
      );
    return j || { status: r.status };
  };
};
const ts = { "X-Turnstile-Token": "XXXX.DUMMY.TOKEN.XXXX" };
const go = client();
await go("GET", "/auth/csrf");
const A = {
  Authorization:
    "Bearer " +
    (
      await go(
        "POST",
        "/auth/login",
        { email: "owner@demo.example", password: pw },
        ts,
      )
    ).accessToken,
};
const id = (await go("GET", "/locations")).content[0].id;
const menu = await go("GET", `/locations/${id}/menu`);
const item =
  menu.categories
    .flatMap((c) => c.items)
    .find((i) => !i.modifierGroups?.length) ?? menu.categories[0].items[0];
const lines = [{ itemId: item.id, quantity: 1 }],
  idem = () => ({ "Idempotency-Key": crypto.randomUUID() }),
  out = {};
const till = (more) =>
  go(
    "POST",
    `/locations/${id}/staff-orders`,
    { fulfillment: "PICKUP", lines, ...more },
    { ...A, ...idem() },
  );
out.till = await till({});
out.tillHere = await till({ fulfillment: "FOR_HERE", label: "Table 4" });
out.tillNamed = await till({ guest: { name: "Maya T." } });
const creds = async (name, kind) => {
  const f = `/tmp/cred-${kind}`;
  if (!fs.existsSync(f)) {
    const c = await go(
      "POST",
      `/admin/locations/${id}/device-pairing-codes`,
      { name, kind },
      A,
    );
    const p = await go(
      "POST",
      "/auth/device/pairing",
      { code: c.code ?? c.pairingCode },
      ts,
    );
    if (p.credential) fs.writeFileSync(f, p.credential, { mode: 0o600 });
  }
  return {
    Authorization:
      "Bearer " +
      (
        await go("POST", "/auth/device", {
          credential: fs.readFileSync(f, "utf8"),
        })
      ).accessToken,
  };
};
const ext = (D, ch, n, more) =>
  go(
    "PUT",
    `/locations/${id}/external-orders/${ch}/${ch}-${n}-${Date.now()}`,
    {
      revision: Date.now(),
      number: n,
      placedAt: new Date().toISOString(),
      paid: true,
      fulfillment: "PICKUP",
      lines: [{ name: item.name, quantity: 2, unitPrice: "12.50" }],
      total: "27.06",
      tax: "2.06",
      ...more,
    },
    D,
  );
for (const d of (
  await go("GET", `/admin/locations/${id}/devices?size=50`, undefined, A)
).content ?? [])
  if (
    /^Old till|^Order reader/.test(d.name) &&
    !fs.existsSync(`/tmp/cred-${d.kind}`)
  )
    await go("DELETE", `/admin/locations/${id}/devices/${d.id}`, undefined, A);
const T = await creds("Old till", "TILL_LINK").catch((e) =>
    console.log(e.message),
  ),
  O = await creds("Order reader", "ORDER_READER").catch((e) =>
    console.log(e.message),
  );
if (T) {
  out.otherTill = await ext(T, "OTHER_TILL", "1182", {});
  out.otherTillHere = await ext(T, "OTHER_TILL", "1183", {
    fulfillment: "FOR_HERE",
    paid: false,
    label: "Table 9",
  });
}
if (O) {
  out.doordash = await ext(O, "DOORDASH", "77A1", { guestName: "Sam R." });
  out.grubhub = await ext(O, "GRUBHUB", "5521", {});
  out.otherSite = await ext(O, "OTHER_WEBSITE", "310", {});
}
{
  const url = base + `/api/v1/admin/locations/${id}`,
    r = await fetch(url, { headers: A }),
    loc = await r.json(),
    s = loc.settings,
    b = {};
  for (const f of (process.env.FIELDS || "").split(","))
    if (f && loc[f] !== undefined) b[f] = loc[f];
  const w = await fetch(url, {
    method: "PUT",
    headers: {
      ...A,
      "Content-Type": "application/json",
      "If-Match": r.headers.get("etag"),
    },
    body: JSON.stringify({
      ...b,
      paymentMethods: { ...s.paymentMethods, cashOnPickup: true },
      tips: s.tips,
      socialLinks: s.socialLinks,
      sendOrderEmails: s.sendOrderEmails,
      scheduledOrders: s.scheduledOrders,
    }),
  });
  if (!w.ok) console.log("cash", w.status, await w.text());
}
const web = (c, more, H = {}) =>
  c(
    "POST",
    `/locations/${id}/orders`,
    { fulfillment: "PICKUP", lines, paymentMethod: "CASH_ON_PICKUP", ...more },
    { ...H, ...ts, ...idem() },
  );
const g = client();
await g("GET", "/auth/csrf");
out.webGuest = await web(g, {
  guest: { name: "Noor A.", email: "noor@example.test", phone: "+12175550123" },
});
const c = client(),
  email = `lama${Date.now()}@example.test`,
  cp = "Test-" + crypto.randomUUID();
await c("GET", "/auth/csrf");
await c(
  "POST",
  "/auth/register",
  { email, password: cp, name: "Zoe Lama" },
  ts,
);
let l = await c("POST", "/auth/login", { email, password: cp }, ts);
if (process.env.DEBUG) console.log(Object.keys(l));
{
  await new Promise((f) => setTimeout(f, 2500));
  const ms = await (
    await fetch("http://localhost:8025/api/v1/messages")
  ).json();
  const m = ms.messages.find((x) => x.To[0].Address === email);
  const t = (
    await (await fetch("http://localhost:8025/api/v1/message/" + m.ID)).json()
  ).Text;
  const token =
    new URL(t.match(/https?:\/\/\S+/)[0]).searchParams.get("token") ??
    t.match(/token=([\w.-]+)/)?.[1];
  await c("POST", "/auth/email/verify", { token }, ts);
  l = await c("POST", "/auth/login", { email, password: cp }, ts);
}
if (l.accessToken) {
  const C = { Authorization: "Bearer " + l.accessToken };
  out.webCustomer = await web(c, {}, C);
  const ou = base + "/api/v1/orders/" + out.webCustomer.id,
    et = (await fetch(ou, { headers: A })).headers.get("etag");
  await go(
    "PATCH",
    "/orders/" + out.webCustomer.id + "/status",
    { status: "CANCELLED" },
    { ...A, "If-Match": et },
  );
  await c("POST", "/me/deletion", { currentPassword: cp }, C);
}
console.log(
  Object.fromEntries(
    Object.entries(out).map(([k, v]) => [
      k,
      v?.orderNumber ?? v?.orderId ?? v?.code ?? v,
    ]),
  ),
);
const list =
  (await go("GET", `/orders?locationId=${id}&size=12`, undefined, A)).orders ??
  [];
if (process.env.DEBUG) {
  const q = await go("GET", "/admin/customers?size=50", undefined, A);
  console.log(JSON.stringify(q).slice(0, 1500));
  console.log(
    (
      await (
        await fetch(base + "/api/v1/admin/customers/export", { headers: A })
      ).text()
    ).slice(0, 900),
  );
}
for (const o of list)
  console.log(
    o.orderNumber,
    o.channel,
    o.status,
    "guest=",
    o.guestName,
    "cust=",
    o.customerName,
    "label=",
    o.label,
    o.externalNumber,
    o.payment,
  );
fs.writeFileSync(
  "/tmp/made.json",
  JSON.stringify(
    list.map((o) => ({ id: o.id, n: o.orderNumber, ch: o.channel })),
  ),
);
for (const o of list.filter((o) => !o.customerName)) {
  const d = await go("GET", "/orders/" + o.id, undefined, A);
  console.log(
    d.orderNumber,
    d.channel,
    "customerId",
    !!d.customerId,
    "customer",
    JSON.stringify(d.customer),
    "guest",
    JSON.stringify(d.guest),
  );
}

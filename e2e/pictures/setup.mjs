// Sets the demo restaurant up with days that cannot be booked. Local copies only.
const base = process.env.BASE ?? "http://demo.localhost:3200";
const password = process.env.E2E_SEED_PASSWORD;
if (!/localhost/.test(base)) throw new Error("local only");
let cookie = "";
const call = async (method, path, { body, headers = {} } = {}) => {
  const res = await fetch(base + "/api/v1" + path, {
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
      ...cookie.split("; ").filter((x) => x && !x.startsWith(n + "=")),
      kv,
    ].join("; ");
  }
  const text = await res.text();
  if (!res.ok)
    throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 600)}`);
  return {
    data: text ? JSON.parse(text) : undefined,
    etag: res.headers.get("etag"),
  };
};
await call("GET", "/auth/csrf");
const xsrf = () => /XSRF-TOKEN=([^;]+)/.exec(cookie)?.[1] ?? "";
const { data: login } = await call("POST", "/auth/login", {
  headers: { "X-XSRF-TOKEN": xsrf() },
  body: { email: "owner@demo.example", password },
});
const auth = () => ({
  "X-XSRF-TOKEN": xsrf(),
  Authorization: `Bearer ${login.accessToken}`,
});
const [location] = (await call("GET", "/locations")).data.content;
const id = location.id,
  zone = location.timeZone;
const day = (n) => {
  const t = new Date(
    new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format() +
      "T12:00:00Z",
  );
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const weekday = (d) =>
  new Date(d + "T12:00:00Z")
    .toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })
    .toUpperCase();
const week = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
];
const shut = weekday(day(4)); // closed every week on this day
const admin = `/admin/locations/${id}`;
// Opening hours: 11 am to 10 pm, closed one weekday, and closed for a holiday in 2 days.
let read = await call("GET", admin, { headers: auth() });
await call("PUT", `${admin}/hours`, {
  headers: { ...auth(), "If-Match": read.etag },
  body: {
    windows: week
      .filter((d) => d !== shut)
      .map((d) => ({ day: d, opensAt: "11:00", closesAt: "22:00" })),
  },
});
await call("PUT", `${admin}/special-hours/${day(2)}`, {
  headers: auth(),
  body: { note: "Holiday" },
});
// Orders for later: three weeks ahead, pickup and delivery, cash.
read = await call("GET", admin, { headers: auth() });
const l = read.data,
  keep = {};
for (const f of [
  "name",
  "address",
  "phone",
  "email",
  "description",
  "timeZone",
  "taxRate",
  "restaurantFee",
  "deliveryFee",
  "minOrderAmount",
  "pickupMinOrderAmount",
  "deliveryMinOrderAmount",
  "preparationMinutes",
  "pickupPreparationMinutes",
  "deliveryPreparationMinutes",
  "lastOrderBufferMinutes",
  "acceptsPickup",
  "acceptsDelivery",
  "acceptingOrders",
  "autoAcceptOrders",
  "cateringInquiries",
])
  if (l[f] !== undefined) keep[f] = l[f];
await call("PUT", admin, {
  headers: { ...auth(), "If-Match": read.etag },
  body: {
    ...keep,
    acceptsDelivery: true,
    pickupPreparationMinutes: 20,
    deliveryPreparationMinutes: 60,
    tips: l.settings.tips,
    socialLinks: l.settings.socialLinks,
    sendOrderEmails: l.settings.sendOrderEmails,
    paymentMethods: {
      ...l.settings.paymentMethods,
      cashOnPickup: true,
      cashOnDelivery: true,
    },
    scheduledOrders: {
      ...l.settings.scheduledOrders,
      enabled: true,
      daysAhead: 21,
    },
  },
});
// Tables: 5 pm to 9 pm, 6 seats in all, a month and a half ahead.
read = await call("GET", `${admin}/reservation-settings`, {
  headers: auth(),
}).catch(() => ({ etag: null }));
await call("PUT", `${admin}/reservation-settings`, {
  headers: { ...auth(), ...(read.etag ? { "If-Match": read.etag } : {}) },
  body: {
    enabled: true,
    hours: week
      .filter((d) => d !== shut)
      .map((d) => ({
        day: d,
        firstSeatingAt: "17:00",
        lastSeatingAt: "21:00",
      })),
    slotMinutes: 30,
    stayMinutes: 300,
    minPartySize: 1,
    maxPartySize: 6,
    guestLimit: 6,
    minNoticeMinutes: 60,
    maxDaysAhead: 45,
    bookingEmails: false,
  },
});
// In 3 days a party of 5 sits from 5 pm: full for 2, one seat left.
if (!process.env.AGAIN)
  await call("POST", `/locations/${id}/phone-reservations`, {
    headers: auth(),
    body: {
      name: "Full house",
      phone: "+12175550188",
      partySize: 5,
      time: `${day(3)}T17:00:00`,
      allowOverLimit: true,
    },
  });
console.log(
  JSON.stringify({
    id,
    zone,
    today: day(0),
    holiday: day(2),
    full: day(3),
    shut,
    lastOrder: day(21),
    lastTable: day(45),
  }),
);

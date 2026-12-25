import { expect, test } from "@playwright/test";

// The production server over HTTP, with no browser.
test.use({ extraHTTPHeaders: { Host: "demo.localhost:3100" } });

const order = "/api/v1/orders/00000000-0000-4000-8000-000000000100";
const auth = { Authorization: "Bearer token-1" };

test("renders the restaurant named by the Host header", async ({ request }) => {
  const html = await (await request.get("/")).text();
  expect(html).toContain("Namche Kitchen");
  expect(html).toContain("Chicken momo");
});

test("forwards API calls with the tenant, ETag and If-Match", async ({
  request,
}) => {
  const read = await request.get(order, { headers: auth });
  expect(read.headers().etag).toBe('"1"');
  const change = (version: string) =>
    request.patch(`${order}/status`, {
      headers: { ...auth, "If-Match": version },
      data: { status: "PREPARING" },
    });
  expect((await change('"0"')).status()).toBe(412);
  expect((await change('"1"')).status()).toBe(200);
});

test("a caller cannot name another tenant", async ({ request }) => {
  const response = await request.get("/api/v1/client-config", {
    headers: { "X-Tenant": "other" },
  });
  expect(await response.json()).toMatchObject({ name: "Namche Kitchen" });
});

test("neither part loads the other's code", async ({ request }) => {
  const scripts = async (path: string) => {
    const html = await (await request.get(path)).text();
    const urls = new Set(html.match(/\/_next\/static\/[^"\\]+\.js/g));
    const bodies = [...urls].map(async (url) =>
      (await request.get(url)).text(),
    );
    return (await Promise.all(bodies)).join();
  };
  const [storefront, admin] = [await scripts("/"), await scripts("/admin")];
  const [guestText, ownerText] = ["Enter your name", "Someone else changed"];
  expect(storefront).toContain(guestText);
  expect(storefront).not.toContain(ownerText);
  expect(admin).toContain(ownerText);
  expect(admin).not.toContain(guestText);
});

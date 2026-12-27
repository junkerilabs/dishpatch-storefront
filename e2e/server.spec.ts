import { expect, test } from "@playwright/test";

// The production server over HTTP, with no browser.
test.use({ extraHTTPHeaders: { Host: "demo.localhost:3100" } });

const order = "/api/v1/orders/00000000-0000-4000-8000-000000000100";
const auth = { Authorization: "Bearer token-1" };

test("renders the restaurant named by the Host header", async ({ request }) => {
  const html = await (await request.get("/menu")).text();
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
      // Every change carries the CSRF token, as the browser sends it.
      headers: { ...auth, "If-Match": version, "X-XSRF-TOKEN": "csrf-1" },
      data: { status: "PREPARING" },
    });
  expect((await change('"0"')).status()).toBe(412);
  expect((await change('"1"')).status()).toBe(200);
});

test("a caller cannot name another tenant", async ({ request }) => {
  const attempts: Record<string, string>[] = [
    { "X-Tenant": "lotus" },
    { "X-Forwarded-Host": "order.lotus.test" },
    { Forwarded: "host=order.lotus.test" },
  ];
  for (const headers of attempts) {
    const response = await request.get("/api/v1/client-config", { headers });
    expect(await response.json()).toMatchObject({ name: "Namche Kitchen" });
  }
});

const lotus = { Host: "lotus.localhost:3100" };

test("two restaurants never see each other's name, menu or session", async ({
  request,
}) => {
  // In turn, twice: a page cached for one must not be served to the other.
  for (let round = 0; round < 2; round++) {
    const demoPage = await (await request.get("/menu")).text();
    const lotusPage = await (
      await request.get("/menu", { headers: lotus })
    ).text();
    expect(demoPage).toContain("Namche Kitchen");
    expect(demoPage).toContain("Chicken momo");
    expect(demoPage).not.toContain("Lotus Thai");
    expect(lotusPage).toContain("Lotus Thai");
    expect(lotusPage).toContain("Pad see ew");
    expect(lotusPage).not.toContain("Namche Kitchen");
  }
  const orders = await request.get("/api/v1/orders", {
    headers: { ...lotus, ...auth },
  });
  expect(orders.status()).toBe(403);
  expect(await orders.json()).toMatchObject({ code: "TENANT_MISMATCH" });
});

test("a restaurant on its own domain is found by that domain", async ({
  request,
}) => {
  const page = await request.get("/", {
    headers: { Host: "order.lotus.test" },
  });
  expect(page.status()).toBe(200);
  expect(await page.text()).toContain("Lotus Thai");
});

test("an unknown address answers 404, for pages and the admin", async ({
  request,
}) => {
  for (const host of ["nobody.localhost:3100", "nobody.example"])
    for (const path of ["/", "/admin"]) {
      const page = await request.get(path, { headers: { Host: host } });
      expect(page.status()).toBe(404);
      const html = await page.text();
      expect(html).toContain("There is no restaurant at this address");
      expect(html).not.toContain("Namche Kitchen");
    }
});

test("a suspended restaurant answers its own page", async ({ request }) => {
  const page = await request.get("/", {
    headers: { Host: "closed.localhost:3100" },
  });
  expect(page.status()).toBe(403);
  expect(await page.text()).toContain("Online ordering is paused");
});

test("the backend's address stays out of the response", async ({ request }) => {
  for (const path of ["/", "/api/v1/client-config"]) {
    const response = await request.get(path);
    const headers = JSON.stringify(response.headers());
    expect(headers).not.toContain("4010");
    expect(response.headers()["x-middleware-rewrite"]).toBeUndefined();
  }
});

test("the backend is told the site, and only an address a front door added", async ({
  request,
}) => {
  const seen = async (headers: Record<string, string>) => {
    await request.get("/api/v1/client-config", { headers });
    return (await request.get("http://localhost:4010/test/seen")).json();
  };
  // The test server counts one front door, so the last entry is the guest.
  const spoofed = await seen({
    "X-Forwarded-For": "1.2.3.4, 203.0.113.9",
    "X-Real-IP": "1.2.3.4",
  });
  expect(spoofed["x-forwarded-for"]).toBe("203.0.113.9");
  expect(spoofed["x-real-ip"]).toBeUndefined();
  expect(spoofed["x-forwarded-host"]).toBe("demo.localhost:3100");
  expect(spoofed["x-forwarded-port"]).toBe("3100");
  expect(spoofed["x-tenant"]).toBe("demo");
  expect(spoofed.host).toBe("localhost:4010");

  // Pages rendered on the server follow the same rule.
  await request.get("/", {
    headers: { "X-Forwarded-For": "1.2.3.4, 198.51.100.7" },
  });
  const fromPage = await (
    await request.get("http://localhost:4010/test/seen")
  ).json();
  expect(fromPage["x-forwarded-for"]).toBe("198.51.100.7");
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
  // Words that only one part's code holds: a guest's forms and dish sheet,
  // and the admin's "someone else changed this" notice and its shell.
  const guestWords = ["Enter your name", "Add to order"];
  const ownerWords = ["Someone else changed", "View my site"];
  const guestPages = ["/", "/menu", "/cart", "/checkout", "/track", "/sign-in"];
  const adminPages = [
    "/admin",
    "/admin/orders",
    "/admin/menu",
    "/admin/customers",
    "/admin/promos",
    "/admin/settings",
  ];
  // The checkout form is still on the ordering proof page.
  const guestCode = await Promise.all(
    ["/order-proof", ...guestPages].map(scripts),
  );
  const adminCode = await Promise.all(adminPages.map(scripts));
  // Each word is really in its own part, so its absence means something.
  // (Asked as yes or no: a failure then names the page, not a file of code.)
  const holds = (code: string, word: string) => code.includes(word);
  for (const word of guestWords)
    expect(holds(guestCode.join(), word), `guest code has "${word}"`).toBe(
      true,
    );
  for (const word of ownerWords)
    expect(holds(adminCode.join(), word), `admin code has "${word}"`).toBe(
      true,
    );
  const guestNames = ["/order-proof", ...guestPages];
  guestCode.forEach((code, index) => {
    for (const word of ownerWords)
      expect(
        holds(code, word),
        `${guestNames[index]} holds admin code ("${word}")`,
      ).toBe(false);
  });
  adminCode.forEach((code, index) => {
    for (const word of guestWords)
      expect(
        holds(code, word),
        `${adminPages[index]} holds storefront code ("${word}")`,
      ).toBe(false);
  });
});

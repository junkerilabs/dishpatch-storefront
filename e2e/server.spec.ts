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

test("lets a mail program load the theme's fonts, and nothing else", async ({
  request,
}) => {
  const css = await request.get("/theme-fonts/himal.css");
  const font = /url\((\/theme-fonts\/files\/[^)]+)\)/.exec(
    await css.text(),
  )?.[1];
  const file = await request.get(font ?? "");
  expect(file.status()).toBe(200);
  expect(file.headers()["access-control-allow-origin"]).toBe("*");
  const page = await request.get("/menu");
  expect(page.headers()["access-control-allow-origin"]).toBeUndefined();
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

test("passes a change on whole, and no body over the limit", async ({
  request,
}) => {
  const check =
    "/api/v1/locations/00000000-0000-4000-8000-000000000010/cart-check";
  const over = await request.post(check, {
    headers: { "Content-Type": "application/json" },
    data: Buffer.alloc(5 * 1024 * 1024, "x"),
  });
  expect(over.status()).toBe(413);
  expect(await over.json()).toMatchObject({ code: "REQUEST_TOO_LARGE" });
});

test("passes on no address that leads out of the API", async ({ request }) => {
  for (const path of ["/api/v1/..%2f..%2ftest%2fseen", "/api/v1/..%5cseen"])
    expect((await request.get(path)).status(), path).toBe(400);
});

test("no cache keeps a page about one person, or its address", async ({
  request,
}) => {
  for (const path of [
    "/checkout",
    "/account",
    "/orders/lookup?token=link-1",
    "/reset-password?token=abc",
    "/admin",
  ]) {
    const headers = (await request.get(path)).headers();
    expect(headers["cache-control"], path).toBe("private, no-store");
    expect(headers["referrer-policy"], path).toBe("strict-origin");
  }
  // The menu is everybody's.
  const menu = (await request.get("/menu")).headers();
  expect(menu["referrer-policy"]).toBe("strict-origin-when-cross-origin");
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
  const ownerWords = ["Someone else changed", "View site"];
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

// Photos (DS-86). This build resizes photos from the stand-in picture
// storage, the one host it was given, and from nowhere else.
const stored = "http://localhost:4010/test/pictures/himal-top0.jpg";
const resized = (photo: string, width: number) =>
  `/_next/image?url=${encodeURIComponent(photo)}&w=${width}&q=75`;

test("a photo from the picture host comes back as WebP, smaller for a narrower screen", async ({
  request,
}) => {
  const original = (await (await request.get(stored)).body()).length;
  const sizes: number[] = [];
  for (const width of [384, 1200, 1920]) {
    const photo = await request.get(resized(stored, width), {
      headers: { Accept: "image/avif,image/webp,*/*" },
    });
    expect(photo.status()).toBe(200);
    expect(photo.headers()["content-type"]).toBe("image/webp");
    sizes.push((await photo.body()).length);
  }
  expect(sizes[0]).toBeLessThan(sizes[1] ?? 0);
  expect(sizes[1]).toBeLessThan(sizes[2] ?? 0);
  expect(sizes[2]).toBeLessThan(original);
});

test("the image service fetches from no host but the picture host", async ({
  request,
}) => {
  for (const photo of [
    "https://photos.test/himal-top0.jpg",
    "https://example.com/photo.jpg",
    // The picture host's name at the start of another's, and its other ports.
    "http://localhost:4010.example.com/test/pictures/a.jpg",
    "http://localhost:3100/icon.png",
    "http://127.0.0.1:4010/test/pictures/a.jpg",
    // This site's own files are not resized either.
    "/icon.png",
  ]) {
    const answer = await request.get(resized(photo, 384));
    expect(answer.status(), photo).toBe(400);
  }
});

test("a page asks for a stored photo in several widths, and for any other as it is", async ({
  request,
}) => {
  const page = async (host: string) =>
    (await request.get("/", { headers: { Host: host } })).text();
  const storedPage = await page("himal-stored.localhost:3100");
  expect(storedPage).toContain(
    `${resized(stored, 640).replaceAll("&", "&amp;")} 640w`,
  );
  const otherPage = await page("himal-demo.localhost:3100");
  expect(otherPage).toContain('src="https://photos.test/himal-top0.jpg"');
  expect(otherPage).not.toContain("/_next/image");
});

test("the admin may frame its own previews and the bot check, and no other site", async ({
  request,
}) => {
  for (const path of ["/admin", "/admin/orders", "/admin/reset-password"]) {
    const response = await request.get(path);
    const rules = response.headers()["content-security-policy"]?.split("; ");
    expect(
      rules?.filter((rule) => rule.startsWith("frame-src")),
      path,
    ).toEqual(["frame-src 'self' https://challenges.cloudflare.com"]);
  }
});

test("a phone learns which app opens a restaurant's links", async ({
  request,
}) => {
  const apple = "/.well-known/apple-app-site-association";
  const android = "/.well-known/assetlinks.json";
  const read = async (file: string) => {
    const answer = await request.get(file, { maxRedirects: 0 });
    // Both kinds of phone take JSON alone, and follow no redirect.
    expect(answer.status()).toBe(200);
    expect(answer.headers()["content-type"]).toContain("application/json");
    return answer.json();
  };
  expect((await read(apple)).applinks.details[0].appIDs).toEqual([
    "AB12CD34EF.com.namchekitchen.app",
  ]);
  expect((await read(android))[0].target.package_name).toBe(
    "com.namchekitchen.app",
  );
  // A restaurant without an app has neither file, and no link to one.
  for (const file of [apple, android])
    expect((await request.get(file, { headers: lotus })).status()).toBe(404);
  const page = async (headers: Record<string, string> = {}) =>
    (await request.get("/menu", { headers })).text();
  expect(await page()).toContain("details?id=com.namchekitchen.app");
  expect(await page(lotus)).not.toContain("play.google.com");
});

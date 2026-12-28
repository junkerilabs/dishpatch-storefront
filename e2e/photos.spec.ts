import { type Browser, devices, expect, test } from "@playwright/test";

// Photos in the size the screen needs (DS-86). "himal-stored" keeps its
// photos on the picture storage, which this build resizes. The photo there
// is 2400 px wide and 344 kB.
const site = "http://himal-stored.localhost:3100";
const original = 343_835;

test.skip(({ isMobile }) => isMobile, "Opens a phone and a laptop itself");

/** The home page's top photo as this device was sent it. */
async function topPhoto(browser: Browser, device: keyof typeof devices) {
  const context = await browser.newContext(devices[device]);
  const page = await context.newPage();
  const sent = new Map<string, { type: string; bytes: number }>();
  page.on("response", async (response) => {
    if (!response.url().includes("/_next/image")) return;
    sent.set(response.url(), {
      type: response.headers()["content-type"] ?? "",
      bytes: (await response.body().catch(() => Buffer.alloc(0))).length,
    });
  });
  await page.goto(site, { waitUntil: "networkidle" });
  const photo = page.locator("main section").first().locator("img").first();
  await expect(photo).toHaveJSProperty("complete", true);
  const address = await photo.evaluate(
    (img: HTMLImageElement) => img.currentSrc,
  );
  // How many of the screen's own dots the photo is drawn across.
  const shown = await photo.evaluate(
    (img: HTMLImageElement) => img.clientWidth * window.devicePixelRatio,
  );
  await context.close();
  return {
    shown,
    ...(sent.get(address) ?? { type: "not sent", bytes: 0 }),
    width: Number(new URL(address).searchParams.get("w")),
  };
}

test("a phone is sent a smaller photo than a laptop, both as WebP", async ({
  browser,
}, testInfo) => {
  const phone = await topPhoto(browser, "Pixel 7");
  const laptop = await topPhoto(browser, "Desktop Chrome");
  testInfo.annotations.push({
    type: "photo",
    description: `top photo: original ${original} bytes; phone ${phone.width} px, ${phone.bytes} bytes; laptop ${laptop.width} px, ${laptop.bytes} bytes`,
  });
  console.log(testInfo.annotations.at(-1)?.description);
  for (const each of [phone, laptop]) {
    expect(each.type).toBe("image/webp");
    expect(each.bytes).toBeGreaterThan(0);
    expect(each.bytes).toBeLessThan(original);
    // Sharp enough for the screen it is drawn on.
    expect(each.width).toBeGreaterThanOrEqual(Math.floor(each.shown));
  }
  expect(phone.width).toBeLessThan(laptop.width);
  expect(phone.bytes).toBeLessThan(laptop.bytes);
});

test("a photo that is not on the picture host is drawn as it is", async ({
  page,
}) => {
  const asked: string[] = [];
  await page.route("https://photos.test/**", (route) => {
    asked.push(route.request().url());
    return route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><rect width="4" height="3" fill="#b5532a"/></svg>',
    });
  });
  page.on("request", (request) => {
    if (request.url().includes("/_next/image")) asked.push(request.url());
  });
  await page.goto("http://himal-demo.localhost:3100/", {
    waitUntil: "networkidle",
  });
  expect(asked).toContain("https://photos.test/himal-top0.jpg");
  expect(asked.filter((url) => url.includes("/_next/image"))).toEqual([]);
});

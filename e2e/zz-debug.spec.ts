import { test } from "@playwright/test";

const mock = "http://localhost:4010";
for (let run = 0; run < 6; run++)
  test(`thali ${run}`, async ({ page, request }) => {
    await request.post(`${mock}/test/reset`);
    const t0 = Date.now();
    const log = (...a: unknown[]) =>
      console.log("DBG", run, Date.now() - t0, ...a);
    page.on("request", (r) =>
      log(
        "req",
        r.method(),
        r.url().slice(0, 120),
        r.resourceType(),
        r.headers()["next-router-prefetch"] ?? "",
      ),
    );
    page.on("requestfinished", (r) => log("fin", r.url().slice(0, 120)));
    page.on("requestfailed", (r) =>
      log("fail", r.url().slice(0, 120), r.failure()?.errorText),
    );
    page.on("framenavigated", (f) => log("nav", f.url()));
    page.on("console", (m) => log("con", m.text().slice(0, 200)));
    await page.addInitScript(() => {
      for (const n of ["pointerdown", "pointerup", "click"])
        addEventListener(
          n,
          (e) =>
            console.log(
              n,
              (e.target as Element).outerHTML?.slice(0, 120),
              e.defaultPrevented,
            ),
          true,
        );
      addEventListener("click", (e) =>
        console.log("click bubbled", e.defaultPrevented),
      );
    });
    await page.goto("http://demo.localhost:3100/menu");
    await page
      .getByRole("link", { name: "Choose options for Thali plate" })
      .click();
    log("clicked");
    await page
      .waitForURL(/item=/, { timeout: 25_000 })
      .catch(() => log("NEVER"));
    log("end", page.url());
  });

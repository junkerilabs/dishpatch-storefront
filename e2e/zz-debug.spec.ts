import { test } from "@playwright/test";

const mock = "http://localhost:4010";
for (let i = 0; i < 150; i++)
  test(`add ${i}`, async ({ page, request }) => {
    await request.post(`${mock}/test/reset`);
    const lines: string[] = [];
    const t0 = Date.now();
    const say = (...a: unknown[]) =>
      lines.push(`${Date.now() - t0} ${a.map(String).join(" ")}`);
    page.on("request", (r) => {
      if (/menu|cart/.test(r.url()))
        say("req", r.method(), r.url().slice(21, 160), r.headers().rsc ?? "");
    });
    page.on("requestfinished", (r) => {
      if (/menu|cart/.test(r.url())) say("fin", r.url().slice(21, 160));
    });
    page.on("requestfailed", (r) =>
      say("fail", r.url().slice(21, 160), r.failure()?.errorText),
    );
    page.on("framenavigated", (f) => say("nav", f.url().slice(21)));
    page.on("console", (m) => say("con", m.text().slice(0, 160)));
    page.on("pageerror", (m) => say("err", m.message.slice(0, 160)));
    await page.addInitScript(() => {
      for (const n of ["pushState", "replaceState"] as const) {
        const was = history[n].bind(history);
        history[n] = (d: unknown, u: string, l?: string | URL | null) => {
          console.log(n, String(l));
          was(d, u, l);
        };
      }
      for (const n of ["pointerdown", "pointerup", "click"])
        addEventListener(
          n,
          (e) => {
            const at = e.target as Element;
            console.log(
              n,
              at.outerHTML.slice(0, 60),
              at.closest("[role=dialog]") ? "in" : "out",
            );
          },
          true,
        );
    });
    await page.goto("http://cards.localhost:3100/menu");
    await page.getByRole("link", { name: "Add Pad see ew" }).click();
    const sheet = page.getByRole("dialog", { name: "Pad see ew" });
    await sheet.getByRole("button", { name: /Add to order/ }).click();
    say("pressed");
    const gone = await sheet
      .waitFor({ state: "hidden", timeout: 3_000 })
      .then(() => true)
      .catch(() => false);
    if (!gone) {
      say("url", page.url());
      say(
        "cart",
        await page.evaluate(() =>
          JSON.stringify({ ...localStorage }).slice(0, 300),
        ),
      );
      say("status", await page.getByRole("status").allInnerTexts());
      await sheet.getByRole("button", { name: /Add to order/ }).click();
      await page.waitForTimeout(1500);
      say("second press", await sheet.count(), page.url());
      console.log(
        `DBG STUCK ${test.info().project.name} ${i}\n${lines.join("\n")}`,
      );
    }
  });

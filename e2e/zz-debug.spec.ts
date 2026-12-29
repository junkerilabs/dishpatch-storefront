import { expect, type Page, test } from "@playwright/test";

const mock = "http://localhost:4010";
const log = (page: Page, tag: string) => {
  const t0 = Date.now();
  const say = (...a: unknown[]) =>
    console.log("DBG", tag, Date.now() - t0, ...a);
  page.on("requestfailed", (r) =>
    say("fail", r.method(), r.url().slice(0, 100), r.failure()?.errorText),
  );
  page.on("response", (r) => {
    if (r.request().method() !== "GET")
      say("res", r.request().method(), r.status(), r.url().slice(0, 100));
  });
  page.on("console", (m) => say("con", m.type(), m.text().slice(0, 200)));
  page.on("pageerror", (m) => say("err", m.message.slice(0, 200)));
  page.on("framenavigated", (f) => say("nav", f.url()));
  return say;
};
for (let i = 0; i < 4; i++) {
  test(`email ${i}`, async ({ page, request }) => {
    await request.post(`${mock}/test/reset`);
    const say = log(page, `email${i}`);
    await page.goto("/verify-email?token=good-token");
    await page.waitForTimeout(3000);
    say((await page.locator("#main").innerText()).slice(0, 200));
  });
  test(`add ${i}`, async ({ page, request }) => {
    await request.post(`${mock}/test/reset`);
    const say = log(page, `add${i}`);
    await page.goto("http://cards.localhost:3100/menu");
    await page.getByRole("link", { name: "Add Pad see ew" }).click();
    const sheet = page.getByRole("dialog", { name: "Pad see ew" });
    await page.addInitScript(() => {});
    await page.evaluate(() => {
      for (const n of [
        "touchstart",
        "touchend",
        "pointerdown",
        "pointerup",
        "click",
      ])
        addEventListener(
          n,
          (e) => console.log(n, (e.target as Element).outerHTML.slice(0, 90)),
          true,
        );
    });
    const add = sheet.getByRole("button", { name: /Add to order/ });
    say("box", await add.boundingBox());
    await add.click();
    await page.waitForTimeout(2500);
    say(
      "sheet",
      await sheet.count(),
      page.url(),
      await add.boundingBox().catch(() => 0),
    );
    expect(1).toBe(1);
  });
}

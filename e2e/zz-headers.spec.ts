import { test } from "@playwright/test";

test.use({ viewport: { width: 320, height: 700 } });
for (const theme of [
  "comal",
  "smoke",
  "stack",
  "lantern",
  "corner",
  "marquee",
  "detour",
  "dum",
  "table",
  "himal",
  "chowk",
])
  test(`headers ${theme}`, async ({ page }) => {
    await page.goto(`http://demo.localhost:3100/theme-tokens/${theme}/headers`);
    await page.evaluate(() => document.fonts.ready);
    console.log(
      "DBG",
      theme,
      JSON.stringify(
        await page.evaluate(() =>
          [...document.querySelectorAll("[data-testid]")].map((one) => {
            const logo = one.querySelector(".sf-logo")?.getBoundingClientRect();
            const menu = one
              .querySelector("button[aria-label='Open navigation']")
              ?.getBoundingClientRect();
            return [
              one.getAttribute("data-testid"),
              Math.round(logo?.left ?? 0),
              Math.round(logo?.width ?? 0),
              Math.round(logo?.height ?? 0),
              Math.round(menu?.right ?? 0),
            ];
          }),
        ),
      ),
    );
    await page.goto(`http://${theme}-demo.localhost:3100/forgot-password`);
    console.log(
      "DBG forgot",
      theme,
      JSON.stringify(
        await page.evaluate(() => {
          const form = document.querySelector("main form") as HTMLElement;
          const h = form?.querySelector("h1") as HTMLElement;
          const i = form?.querySelector("input") as HTMLElement;
          const r = (e: HTMLElement) => {
            const b = e.getBoundingClientRect();
            return [
              Math.round(b.left),
              Math.round(b.right),
              e.scrollWidth,
              e.clientWidth,
            ];
          };
          return [r(form), r(h), r(i), getComputedStyle(h).fontSize];
        }),
      ),
    );
  });

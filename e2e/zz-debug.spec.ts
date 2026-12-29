import { type Page, test } from "@playwright/test";

const look = (page: Page) =>
  page.evaluate(() => {
    const here = document.activeElement as HTMLElement;
    const r = (e: Element) => {
      const b = e.getBoundingClientRect();
      return [b.left, b.top, b.width, b.height].map(Math.round).join(",");
    };
    const up: string[] = [];
    for (let e: HTMLElement | null = here; e; e = e.parentElement)
      if (
        e === here ||
        e.scrollLeft ||
        e.scrollTop ||
        /auto|scroll|hidden/.test(getComputedStyle(e).overflowX) ||
        e.scrollWidth > e.clientWidth + 1
      )
        up.push(
          `${e.tagName}.${String(e.className).slice(0, 40)} [${r(e)}] sl=${e.scrollLeft} st=${e.scrollTop} sw=${e.scrollWidth} cw=${e.clientWidth} ox=${getComputedStyle(e).overflowX}`,
        );
    const b = here.getBoundingClientRect();
    const top = document.elementFromPoint(
      b.left + b.width / 2,
      b.top + b.height / 2,
    );
    return `${here.tagName} "${(here.getAttribute("aria-label") ?? here.textContent ?? "").slice(0, 30)}" w=${innerWidth} vv=${visualViewport?.offsetLeft},${visualViewport?.scale} sy=${scrollY} top=${top?.outerHTML.slice(0, 160)} in ${top?.closest("section,header")?.className.slice(0, 80)}\n   ${up.join("\n   ")}`;
  });

for (const theme of ["chowk", "forno"])
  for (const [name, path, most, want] of [
    ["account", `http://${theme}-lotus.localhost:3100/account`, 40, /Sign out/],
    ["menu", `http://${theme}-long.localhost:3100/menu`, 25, /Momo and/],
    [
      "tops",
      `http://demo.localhost:3100/theme-tokens/${theme}/tops`,
      200,
      /Previous photo/,
    ],
  ] as const)
    test(`${theme} ${name}`, async ({ browser }) => {
      test.setTimeout(120_000);
      const context = await browser.newContext({
        viewport: { width: 320, height: 800 },
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      await page.request.post("http://localhost:4010/test/reset");
      if (name === "account") {
        await page.goto(
          `http://${theme}-lotus.localhost:3100/sign-in?next=/account`,
        );
        const form = page.getByRole("form", { name: "Sign in" });
        await form.getByLabel("Email").fill("customer@demo.example");
        await form.getByLabel("Password", { exact: true }).fill("right");
        await form.getByRole("button", { name: "Sign in" }).click();
        await page.waitForURL(/account$/);
      } else await page.goto(path);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(500);
      for (let i = 0; i < most; i++) {
        await page.keyboard.press("Tab");
        const at = await page.evaluate(() =>
          document.activeElement === document.body
            ? ""
            : (document.activeElement?.getAttribute("aria-label") ??
              document.activeElement?.textContent ??
              ""),
        );
        if (!want.test(at)) continue;
        for (const wait of [50, 1000]) {
          await page.waitForTimeout(wait);
          console.log("DBG", theme, name, wait, await look(page));
        }
        if (name !== "tops") break;
      }
    });

test("admin customers and dates", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 800 },
    isMobile: true,
    hasTouch: true,
    baseURL: "http://demo.localhost:3100",
  });
  const page = await context.newPage();
  await page.request.post("http://localhost:4010/test/reset");
  const signIn = async (path: string) => {
    await page.goto(path);
    await page.getByLabel("Email").fill("owner@demo.example");
    await page.getByLabel("Password", { exact: true }).fill("right");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);
  };
  await signIn("/admin/customers");
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(
      () => document.activeElement?.textContent ?? "",
    );
    if (!/^(Orders|Last order)$/.test(at)) continue;
    await page.waitForTimeout(1000);
    console.log("DBG", "customers", await look(page));
  }
  await page.goto("/admin/reviews");
  await page.waitForLoadState("networkidle");
  const date = page.locator("input[type=date]").first();
  const shot = () => date.screenshot({ animations: "disabled" });
  const plain = await shot();
  await date.focus();
  for (let i = 0; i < 6; i++) {
    const now = await shot();
    console.log(
      "DBG date",
      i,
      "changed",
      !now.equals(plain),
      now.length,
      plain.length,
      await date.evaluate((d) => [
        document.activeElement === d,
        d.matches(":focus-visible"),
        d.matches(":focus"),
        getComputedStyle(d).outline,
        getComputedStyle(d).boxShadow.slice(0, 80),
      ]),
    );
    await page.keyboard.press("Tab");
  }
});

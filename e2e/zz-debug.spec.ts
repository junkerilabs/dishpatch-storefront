import { test } from "@playwright/test";

// Does a request sent on a connection the server is about to close get lost?
for (const idle of [4_700, 4_900, 5_000, 5_100, 5_300, 5_900])
  test(`idle ${idle}`, async ({ page, request }) => {
    test.setTimeout(90_000);
    await request.post("http://localhost:4010/test/reset");
    page.on("requestfailed", (r) =>
      console.log("DBG", idle, "fail", r.method(), r.failure()?.errorText),
    );
    await page.goto("/contact");
    await page.waitForLoadState("networkidle");
    const out: string[] = [];
    for (let i = 0; i < 8; i++) {
      await page.evaluate(() => fetch("/robots.txt").then((r) => r.text()));
      await page.waitForTimeout(idle + i * 12);
      out.push(
        await page.evaluate(() =>
          fetch("/api/v1/auth/csrf-none", { method: "POST" }).then(
            (r) => String(r.status),
            (e) => String(e),
          ),
        ),
      );
    }
    console.log("DBG", idle, out.join(" | "));
  });

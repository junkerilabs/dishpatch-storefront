import { test } from "@playwright/test";

// Does a request sent on a connection the server is about to close get lost?
for (const idle of [5_920, 5_945, 5_970, 5_995, 6_020, 6_045])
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
      await page.waitForTimeout(idle + i * 3);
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

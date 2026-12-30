import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";
import {
  checkButton,
  checkFrame,
  guarded,
  standInForTurnstile,
} from "./turnstile-stand-in";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

/** Stands in for the app's web view, and keeps what the page tells the app. */
async function insideTheApp(page: Page) {
  const told: { type: string; form: string; token?: string }[] = [];
  await page.exposeFunction("tellTheApp", (message: string) =>
    told.push(JSON.parse(message)),
  );
  await page.addInitScript(() => {
    const app = window as unknown as Record<string, unknown>;
    app.ReactNativeWebView = { postMessage: app.tellTheApp };
  });
  return told;
}

test("the app gets a token that registers one guest, once, and only that form", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  await standInForTurnstile(page);
  const told = await insideTheApp(page);
  await page.goto(`${guarded}/app-check/sign-up`);
  await expect(checkButton(page)).toBeVisible();
  // The check and nothing around it, in the restaurant's own look.
  await expect(page.locator("header, footer, nav")).toHaveCount(0);
  await expect(page.locator("[data-theme]")).toHaveCount(1);
  await checkPage(page, "app-check");
  await checkButton(page).click();
  await expect.poll(() => told.at(-1)?.type).toBe("token");
  const token = told.at(-1)?.token ?? "";

  const send = (path: string, data: object) =>
    request.post(`${mock}/api/v1${path}`, {
      data,
      headers: {
        "X-Turnstile-Token": token,
        "X-Tenant": "guarded",
        "X-XSRF-TOKEN": "csrf-1",
      },
    });
  const guest = {
    name: "Asha Rai",
    email: "customer@demo.example",
    password: "long enough 1",
  };
  const elsewhere = await send("/auth/password/forgot", { email: guest.email });
  expect((await elsewhere.json()).code).toBe("TURNSTILE_FAILED");
  expect((await send("/auth/register", guest)).ok()).toBe(true);
  const again = await send("/auth/register", guest);
  expect((await again.json()).code).toBe("TURNSTILE_FAILED");
  expect(problems).toEqual([]);
});

test("a check that cannot load says so, and can be tried again", async ({
  page,
}) => {
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.abort(),
  );
  const told = await insideTheApp(page);
  await page.goto(`${guarded}/app-check/guest-order`);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "The security check could not load.",
  );
  await expect.poll(() => told.at(-1)?.type).toBe("failed");
  await checkPage(page, "app-check-failed");
  await page.unroute("https://challenges.cloudflare.com/**");
  await standInForTurnstile(page);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(checkButton(page)).toBeVisible();
});

test("the check fits the narrowest phone, and search leaves it out", async ({
  page,
}) => {
  await standInForTurnstile(page);
  for (const [width, height] of [
    [300, 65],
    [280, 140],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${guarded}/app-check/sign-up`);
    await expect(checkFrame(page)).toBeInViewport({ ratio: 1 });
  }
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
});

test("only a form of the app gets a check", async ({ page }) => {
  await standInForTurnstile(page);
  await page.goto(`${guarded}/app-check/operator-sign-in`);
  await expect(
    page.getByRole("heading", { name: "We can’t find that page" }),
  ).toBeVisible();
  await expect(checkFrame(page)).toHaveCount(0);
});

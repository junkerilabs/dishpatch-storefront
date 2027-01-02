import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { checkPage, watch } from "./check-page";

// The order screens follow the backend's live stream (KAN-384), and ask
// every few seconds when they cannot.

const mock = "http://localhost:4010/test";
test.beforeEach(({ request }) => request.post(`${mock}/reset`));

const signIn = async (page: Page, path: string, role = "staff") => {
  await page.goto(path);
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};
const rows = (page: Page) =>
  page.locator("[data-order]").filter({ visible: true });
const live = (page: Page) => page.getByText("Live", { exact: true });
const polling = (page: Page) => page.getByText("Updates every 5 seconds");
const newOrder = (request: APIRequestContext) =>
  request.post(`${mock}/new-order`, { data: { downtown: true } });
const streams = async (request: APIRequestContext) =>
  (await (await request.get(`${mock}/order-events`)).json()) as {
    open: number;
    asked: string[];
  };
const setStreams = (request: APIRequestContext, how: string) =>
  request.post(`${mock}/order-events`, { data: { how } });

for (const [screen, path] of [
  ["kitchen view", "/admin/orders/kitchen"],
  ["order list", "/admin/orders"],
] as const)
  test(`a new order is on an open ${screen} within 2 seconds`, async ({
    page,
    request,
  }) => {
    const problems = watch(page);
    await signIn(page, path);
    await expect(rows(page)).toHaveCount(2);
    await expect(live(page)).toBeVisible();
    await page.mouse.move(2, 2);
    // Four in a row, so that none is a lucky reading of the clock.
    for (const count of [3, 4, 5, 6]) {
      await newOrder(request);
      await expect(rows(page)).toHaveCount(count, { timeout: 2_000 });
    }
    await checkPage(page, `admin-live-${path.split("/").at(-1)}`, false);
    expect(problems).toEqual([]);
  });

test("a change made on another screen shows at once", async ({
  page,
  browser,
}) => {
  await signIn(page, "/admin/orders/kitchen");
  await expect(live(page)).toBeVisible();
  const other = await browser.newContext();
  const second = await other.newPage();
  await signIn(second, "/admin/orders");
  await rows(second)
    .filter({ hasText: "#A-101" })
    .getByRole("button", { name: /Mark as ready/ })
    .click();
  await expect(rows(page).filter({ hasText: "#A-101" })).toContainText(
    "Ready",
    { timeout: 2_000 },
  );
  await other.close();
});

test("it connects again by itself, and says where it was", async ({
  page,
  request,
}) => {
  await signIn(page, "/admin/orders/kitchen");
  await expect(live(page)).toBeVisible();
  await page.mouse.move(2, 2);
  // As every 15 minutes, and whenever the access token runs out.
  await request.post(`${mock}/expire-tokens`);
  await newOrder(request);
  await expect
    .poll(async () => {
      const { open, asked } = await streams(request);
      return [open, asked.length];
    })
    .toEqual([1, 2]);
  await expect(rows(page)).toHaveCount(3, { timeout: 2_000 });
  await newOrder(request);
  await expect(rows(page)).toHaveCount(4, { timeout: 2_000 });
  await expect(live(page)).toBeVisible();
  const { asked } = await streams(request);
  expect(asked[0]).toBe("");
  // The last event it got, so the backend can say what it missed.
  expect(Date.parse(asked.at(-1) ?? "")).not.toBeNaN();
});

test("what changed while the connection was down shows once it is back, each once", async ({
  page,
  context,
  request,
}) => {
  await signIn(page, "/admin/orders/kitchen");
  await expect(live(page)).toBeVisible();
  await page.mouse.move(2, 2);
  await context.setOffline(true);
  await expect(page.getByText(/Connection lost\./)).toBeVisible({
    timeout: 15_000,
  });
  await expect(live(page)).toBeHidden();
  for (let i = 0; i < 3; i++) await newOrder(request);
  await expect(rows(page)).toHaveCount(2);
  await context.setOffline(false);
  await expect(page.getByText(/Connection lost\./)).toBeHidden({
    timeout: 15_000,
  });
  await expect(rows(page)).toHaveCount(5);
  await expect(live(page)).toBeVisible();
  const numbers = (await rows(page).allTextContents()).map(
    (text) => /#(A-\d+)/.exec(text)?.[1],
  );
  expect(new Set(numbers).size).toBe(5);
});

test("with the stream refused it asks every few seconds, and goes live when it can", async ({
  page,
  request,
}) => {
  await setStreams(request, "blocked");
  await signIn(page, "/admin/orders/kitchen");
  await expect(rows(page)).toHaveCount(2);
  await expect(polling(page)).toBeVisible();
  await page.mouse.move(2, 2);
  await newOrder(request);
  await expect(rows(page)).toHaveCount(3, { timeout: 8_000 });
  await expect(polling(page)).toBeVisible();
  await expect(page.getByText(/Connection lost/)).toHaveCount(0);
  await setStreams(request, "allowed");
  await expect(live(page)).toBeVisible({ timeout: 35_000 });
});

test("leaving the screen lets the stream go", async ({ page, request }) => {
  await signIn(page, "/admin/orders");
  await expect(live(page)).toBeVisible();
  expect((await streams(request)).open).toBe(1);
  await rows(page).first().getByRole("link").click();
  await expect(page).toHaveURL(/orders\/0000/);
  await expect.poll(async () => (await streams(request)).open).toBe(0);
  await page.goBack();
  await expect(live(page)).toBeVisible();
});

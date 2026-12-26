import { expect, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
const fail = (how: "broken" | "silent" | null) =>
  fetch(`${mock}/test/failing`, {
    method: "POST",
    body: JSON.stringify({ host: "demo", how }),
  });
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});
test.afterEach(() => fail(null));

test("a page that does not exist answers 404 in the restaurant's theme", async ({
  page,
}) => {
  const problems = watch(page);
  for (const path of ["/no-such-page", "/menu/extra/deep"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(
      page.getByRole("heading", { level: 1, name: "We can’t find that page" }),
    ).toBeVisible();
  }
  await expect(page).toHaveTitle("We can’t find that page · Namche Kitchen");
  // Himal's page colour and display type: the theme is here.
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(255, 248, 236)",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS(
    "font-family",
    /Yatra One/,
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex",
  );
  await checkPage(page, "problem-not-found");
  await page.getByRole("link", { name: "Back to the menu" }).click();
  await expect(page).toHaveURL(/\/menu$/);
  await expect(
    page.getByRole("link", { name: "Add Chicken momo" }),
  ).toBeVisible();
  expect(problems.filter((one) => !/404/.test(one))).toEqual([]);
});

test("another restaurant's missing page is in its own theme", async ({
  page,
}) => {
  const response = await page.goto("http://lotus.localhost:3100/nothing-here");
  expect(response?.status()).toBe(404);
  await expect(page).toHaveTitle("We can’t find that page · Lotus Thai");
  await expect(page.getByText("Namche Kitchen")).toHaveCount(0);
  // Table's dark page.
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(27, 17, 20)",
  );
  await checkPage(page, "problem-not-found-table");
});

test("a backend error answers 500 with the request id, in the theme", async ({
  page,
}) => {
  // The site has been open, so this server knows its look and phone number.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await fail("broken");
  const response = await page.goto("/menu");
  expect(response?.status()).toBe(500);
  await expect(
    page.getByRole("heading", { level: 1, name: "Something went wrong" }),
  ).toBeVisible();
  await expect(page.getByText("req-e2e-500")).toBeVisible();
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(255, 248, 236)",
  );
  await expect(
    page.getByRole("link", { name: "Back to the menu" }),
  ).toBeVisible();
  await checkPage(page, "problem-error");

  // Once the backend is well again, "Try again" opens the page asked for.
  await fail(null);
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(
    page.getByRole("link", { name: "Add Chicken momo" }),
  ).toBeVisible();
});

test("a backend that does not answer gets 503 and a way to call the restaurant", async ({
  page,
}) => {
  await page.goto("/contact");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await fail("silent");
  const response = await page.goto("/menu");
  expect(response?.status()).toBe(503);
  expect(response?.headers()["retry-after"]).toBe("60");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Online ordering is not answering right now",
    }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/· Namche Kitchen$/);
  await checkPage(page, "problem-not-answering");
});

test("unknown and suspended restaurants get a plain page that says nothing more", async ({
  page,
}) => {
  for (const [host, status, title] of [
    ["nobody", 404, "There is no restaurant at this address"],
    ["closed", 403, "Online ordering is paused for this restaurant"],
  ] as const) {
    const response = await page.goto(`http://${host}.localhost:3100/menu`);
    expect(response?.status()).toBe(status);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    // No theme, no links, no restaurant's name.
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      "rgb(250, 250, 249)",
    );
    await expect(page.getByRole("link")).toHaveCount(0);
    await checkPage(page, `problem-${host}`);
  }
});

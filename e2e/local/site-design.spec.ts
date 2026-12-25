import { expect, test } from "@playwright/test";
import { checkPage, watch } from "../check-page";
import {
  demoContent,
  previewLink,
  publishDesign,
  saveDraft,
} from "./site-design";

// Whatever a test leaves as the draft, guests keep the demo design.
test.afterEach(async ({ request }) => {
  await publishDesign(request, demoContent);
});

test("the demo restaurant's published design reaches the site", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  await publishDesign(request, demoContent);
  const design = await (await request.get("/api/v1/site-design")).json();
  expect(design.content.top.heading).toBe(demoContent.top.heading);

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const frame = page.locator(".sf");
  await expect(frame).toHaveAttribute("data-theme", design.look.theme);
  await expect(frame).toHaveCSS("font-family", /^"?Mukta/);
  await checkPage(page, "home-published");
  expect(problems).toEqual([]);
});

test("the home page shows dishes from the backend's live menu", async ({
  page,
  request,
}) => {
  const locations = await (await request.get("/api/v1/locations")).json();
  const location = await (
    await request.get(`/api/v1/locations/${locations.content[0].id}`)
  ).json();
  const menu = await (
    await request.get(`/api/v1/locations/${location.id}/menu`)
  ).json();
  const [first, second] = menu.categories.flatMap(
    (category: { items?: { id: string; name: string; price: string }[] }) =>
      category.items ?? [],
  );
  await publishDesign(request, {
    ...demoContent,
    sections: [
      {
        type: "FEATURED_DISHES",
        enabled: true,
        heading: "Most ordered",
        items: [{ menuItemId: second.id }, { menuItemId: first.id }],
      },
      {
        type: "OFFER",
        enabled: true,
        heading: "An offer for the test",
        couponCode: "TESTCODE",
      },
      ...demoContent.sections,
    ],
  });

  const problems = watch(page);
  await page.goto("/");
  const dishes = page.locator("#featured").getByRole("listitem");
  await expect(dishes).toHaveCount(2);
  await expect(dishes.nth(0)).toContainText(second.name);
  await expect(dishes.nth(1)).toContainText(first.name);
  // The price is the menu's own figure, shown as money.
  const price = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: location.currency,
  }).format(first.price);
  await expect(dishes.nth(1)).toContainText(price);
  await expect(
    page.getByRole("link", { name: "Add to my order" }),
  ).toHaveAttribute("href", "/menu?coupon=TESTCODE");
  await checkPage(page, "home-dishes");
  expect(problems).toEqual([]);
});

test("a draft shows through its preview link, and guests see it only once published", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  await publishDesign(request, demoContent);
  const heading = `A new heading ${Date.now()}`;
  await saveDraft(request, {
    ...demoContent,
    top: { ...demoContent.top, heading },
  });

  // Guests still get the published design.
  const live = await (await request.get("/api/v1/site-design")).json();
  expect(live.content.top.heading).toBe(demoContent.top.heading);

  const response = await page.goto(await previewLink(request));
  await expect(page.getByRole("status")).toContainText("Preview");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  await expect(
    page.getByRole("heading", { name: demoContent.sections[1].heading }),
  ).toBeVisible();
  const headers = response?.headers() ?? {};
  expect(headers["cache-control"]).toContain("no-store");
  expect(headers["x-robots-tag"]).toContain("noindex");
  await checkPage(page, "preview-draft");

  // Published without a deploy: the next request for the design has it.
  await publishDesign(request, {
    ...demoContent,
    top: { ...demoContent.top, heading },
  });
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/v1/site-design")).json()).content.top
          .heading,
    )
    .toBe(heading);
  expect(problems).toEqual([]);
});

test("a preview link that is wrong says it has ended", async ({ page }) => {
  await page.goto("/preview/AVQo9VWDq3XQsrUVTvfYQ-not-a-real-link");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "This preview has ended",
  );
});

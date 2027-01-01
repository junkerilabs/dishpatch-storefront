import { expect, test } from "@playwright/test";
import { checkPage, watch } from "../check-page";
import { asOwner, setCashOnPickup } from "./backend";
import {
  demoContent,
  previewLink,
  publishDesign,
  saveDraft,
} from "./site-design";

/** What the demo had, for a test that lets guests pay at pickup. */
let cashWas: { id: string; on: boolean } | undefined;

// Whatever a test leaves as the draft, guests keep the demo design.
test.afterEach(async ({ request }) => {
  if (cashWas) await setCashOnPickup(request, cashWas.id, cashWas.on);
  cashWas = undefined;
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
  // An offer can only be ordered where there is a way to pay.
  cashWas = {
    id: location.id,
    on: await setCashOnPickup(request, location.id, true),
  };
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
  // The storefront and the backend each keep a location for a short while.
  await expect(async () => {
    await page.goto("/");
    await expect(
      page.getByRole("link", { name: "Add to my order" }),
    ).toHaveAttribute("href", "/menu?coupon=TESTCODE", { timeout: 3_000 });
  }).toPass({ timeout: 90_000 });
  await checkPage(page, "home-dishes");
  expect(problems).toEqual([]);
});

test("the home page shows the backend's real reviews, hours and rewards state", async ({
  page,
  request,
}) => {
  const locations = await (await request.get("/api/v1/locations")).json();
  const location = locations.content[0];
  const program = await (await request.get("/api/v1/loyalty/program")).json();
  const owner = await asOwner(request);
  const body = `E2E review ${Date.now()}`;
  const added = await request.post(`/api/v1/locations/${location.id}/reviews`, {
    headers: owner,
    data: {
      body,
      rating: 4,
      reviewerName: "E2E Guest",
      source: "GOOGLE",
      reviewedAt: new Date().toISOString(),
    },
  });
  expect(added.status(), await added.text()).toBe(201);
  const review = await added.json();

  try {
    await publishDesign(request, {
      ...demoContent,
      sections: [
        { type: "REVIEWS", enabled: true },
        { type: "REWARDS", enabled: true },
        { type: "LOCATIONS", enabled: true },
        ...demoContent.sections.filter((section) => section.type !== "REWARDS"),
      ],
    });

    const problems = watch(page);
    await page.goto("/");
    // The newest review is the one just added.
    const first = page.getByRole("figure").first();
    await expect(first).toContainText(body);
    await expect(first).toContainText("E2E Guest · on Google");
    await expect(
      first.getByRole("img", { name: "4 out of 5 stars" }),
    ).toBeVisible();

    const card = page.locator("#locations").getByRole("listitem").first();
    await expect(card.getByRole("heading", { level: 3 })).toHaveText(
      location.name,
    );
    await expect(card.locator("dl")).toBeVisible();
    // The section shows exactly when the restaurant's program is on.
    await expect(page.locator("#rewards")).toHaveCount(program.enabled ? 1 : 0);
    await expect(page.getByText("Pickup only for now.")).toBeVisible();
    await checkPage(page, "home-information");
    expect(problems).toEqual([]);
  } finally {
    const removed = await request.delete(
      `/api/v1/locations/${location.id}/reviews/${review.id}`,
      { headers: owner },
    );
    expect(removed.status(), await removed.text()).toBeLessThan(300);
  }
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

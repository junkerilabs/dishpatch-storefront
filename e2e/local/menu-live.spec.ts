import { expect, test } from "@playwright/test";
import { checkPage, watch } from "../check-page";

test("a guest browses the demo restaurant's real menu", async ({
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
  const categories: {
    name: string;
    items?: { name: string; price: string }[];
  }[] = menu.categories.filter(
    (category: { items?: unknown[] }) => category.items?.length,
  );
  const dishes = categories.flatMap((category) => category.items ?? []);

  const problems = watch(page);
  await page.goto("/menu");
  await expect(
    page.locator("[data-category]").getByRole("heading", { level: 2 }),
  ).toHaveText(categories.map((category) => category.name));
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(
    dishes.length,
  );
  // The location's own price, shown as money.
  const first = dishes[0];
  const price = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: location.currency,
  }).format(Number(first.price));
  await expect(
    page.getByRole("listitem").filter({ hasText: first.name }).first(),
  ).toContainText(price);

  await page
    .getByRole("searchbox", { name: "Search the menu" })
    .fill(first.name);
  await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText(
    first.name,
  );
  await checkPage(page, "menu-demo");
  expect(problems).toEqual([]);
});

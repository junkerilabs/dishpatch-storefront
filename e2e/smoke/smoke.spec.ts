import { expect, test } from "@playwright/test";

const sites = (process.env.SMOKE_SITES ?? "")
  .split(",")
  .map((site) => site.trim().replace(/\/$/, ""))
  .filter(Boolean);

test("SMOKE_SITES names at least one restaurant's address", () => {
  expect(sites.length, "Set SMOKE_SITES to the sites to check").toBeGreaterThan(
    0,
  );
});

for (const site of sites) {
  test(`${site} opens, in its own name`, async ({ page }) => {
    const response = await page.goto(`${site}/`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator(".sf")).toHaveAttribute("data-theme", /.+/);
  });

  test(`${site} shows its menu`, async ({ page }) => {
    await page.goto(`${site}/menu`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("menu");
    await expect(
      page.getByRole("searchbox", { name: "Search the menu" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 3 }).first()).toBeVisible();
  });

  test(`${site} offers the admin's sign-in`, async ({ page }) => {
    const response = await page.goto(`${site}/admin`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading").first()).toBeVisible();
  });

  if (process.env.SITE_ENVIRONMENT !== "production")
    test(`${site} is kept out of search engines`, async ({ request }) => {
      const response = await request.get(`${site}/`);
      expect(response.headers()["x-robots-tag"]).toContain("noindex");
    });
}

if (sites.length > 1)
  test("each restaurant has its own name", async ({ request }) => {
    const names = await Promise.all(
      sites.map(
        async (site) =>
          (await (await request.get(`${site}/api/v1/client-config`)).json())
            .name,
      ),
    );
    expect(new Set(names).size).toBe(sites.length);
  });

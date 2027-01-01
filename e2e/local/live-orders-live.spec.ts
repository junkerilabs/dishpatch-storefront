import { expect, type Page, test } from "@playwright/test";
import {
  accounts,
  asOwner,
  cancelOrder,
  password,
  pressSignIn,
} from "./backend";

// KAN-384: the kitchen's screen follows the real backend's live stream.

const rows = (page: Page) =>
  page.locator("[data-order]").filter({ visible: true });

test("an order placed elsewhere is on the kitchen's screen within 2 seconds, and leaves it as fast", async ({
  page,
  request,
}, info) => {
  // The way to the kitchen's screen is on a wide screen only.
  test.skip(info.project.name === "phone");
  const [{ id: locationId }] = (
    await (await request.get("/api/v1/locations")).json()
  ).content;
  const menu = await (
    await request.get(`/api/v1/locations/${locationId}/menu`)
  ).json();
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.staff);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await page.getByRole("link", { name: "Kitchen view" }).click();
  await expect(page.getByText("Live", { exact: true })).toBeVisible();
  await page.mouse.move(2, 2);

  const headers = await asOwner(request);
  const placed = await request.post(
    `/api/v1/locations/${locationId}/staff-orders`,
    {
      headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
      data: {
        fulfillment: "PICKUP",
        lines: [{ itemId: menu.categories[0].items[0].id, quantity: 1 }],
      },
    },
  );
  expect(placed.status(), await placed.text()).toBe(201);
  const { id, orderNumber } = await placed.json();
  const row = rows(page).filter({ hasText: `#${orderNumber}` });
  await expect(row).toHaveCount(1, { timeout: 2_000 });
  await cancelOrder(request, id);
  await expect(row).toHaveCount(0, { timeout: 2_000 });
});

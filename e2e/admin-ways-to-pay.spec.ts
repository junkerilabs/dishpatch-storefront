import { expect, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

// KAN-461: a location's own ways to pay, against the stand-in backend.
const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

const downtown = "00000000-0000-4000-8000-000000000009";

test("a manager puts the restaurant's own ways to pay on the till", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto(`/admin/settings?location=${downtown}&tab=ways-to-pay`);
  await page.getByLabel("Email").fill("manager@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("None of your own yet")).toBeVisible();
  // No delivery service is on the till before somebody switches it on.
  const services = page.getByRole("list", { name: "Delivery services" });
  await expect(services.getByRole("switch", { checked: false })).toHaveCount(3);
  const doorDash = services.getByRole("switch", { name: /DoorDash/ });
  await doorDash.click();
  await expect(doorDash).toBeChecked();
  const add = page.getByRole("button", { name: "Add a way to pay" });
  for (const name of ["House voucher", "Campus Eats", "Catering invoice"]) {
    await add.focus();
    await page.keyboard.press("Enter");
    const box = page.getByLabel("Name on the button");
    await expect(box).toBeFocused();
    await page.keyboard.type(name);
    if (name === "Catering invoice")
      await checkPage(page, "admin-ways-to-pay-add");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("switch", { name: `Show ${name} on the till` }),
    ).toBeChecked();
    await expect(add).toBeFocused();
  }

  const catering = page.getByRole("switch", {
    name: "Show Catering invoice on the till",
  });
  await catering.click();
  await expect(catering).not.toBeChecked();
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "Move Campus Eats" }).focus();
  await page.keyboard.press("ArrowUp");
  await saved;
  await page.reload();
  await expect(services.getByRole("switch", { checked: true })).toHaveCount(1);
  await expect(doorDash).toBeChecked();
  const own = page.getByRole("list", { name: "Your own ways to pay" });
  await expect(own.getByRole("listitem").first()).toContainText("Campus Eats");
  await expect(own.getByRole("listitem").last()).toContainText("Hidden");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await checkPage(page, "admin-ways-to-pay");
  expect(problems).toEqual([]);
});

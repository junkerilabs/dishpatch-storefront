import { expect, type Page, test } from "@playwright/test";
import { accounts, password } from "../local/backend";

// Ways to pay on a real server, with pictures. Never merged.
test.setTimeout(180_000);
const combo = process.env.COMBO ?? "";
const shot = async (page: Page, name: string) => {
  for (const [size, viewport] of Object.entries({
    computer: { width: 1280, height: 900 },
    phone: { width: 390, height: 844 },
  })) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(600);
    const wide = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect.soft(wide, `${name} ${size} is too wide`).toBeLessThanOrEqual(0);
    await page.screenshot({
      path: `pictures/${combo}-${name}-${size}.jpg`,
      type: "jpeg",
      quality: 78,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
};

test("ways to pay", async ({ page }) => {
  await page.goto("/admin/settings?tab=ways-to-pay");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Till payment methods" }).first(),
  ).toBeVisible();
  const chips = page.getByRole("list", { name: "Always on" });
  await expect(chips).toBeVisible();
  await shot(page, "start");
  const service = (name: string) =>
    page.getByRole("switch", { name: `Show ${name} on the till` });
  const add = async (name: string) => {
    await page.getByRole("button", { name: "Add payment method" }).click();
    await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
    await page.getByRole("button", { name: "Add", exact: true }).click();
  };
  if (combo === "after") {
    for (const name of ["Grubhub", "DoorDash", "Uber Eats"])
      await expect(service(name)).not.toBeChecked();
    await expect(chips).toHaveText("CashCard");
    await service("DoorDash").click();
    await expect(service("DoorDash")).toBeChecked();
    await service("Grubhub").click();
    await expect(service("Grubhub")).toBeChecked();
    await service("Grubhub").click();
    await expect(service("Grubhub")).not.toBeChecked();
    await add("Uber Eats");
    await expect(
      page.getByText("Turn this on under Delivery services."),
    ).toBeVisible();
    await shot(page, "refused");
    await page.keyboard.press("Escape");
  } else await expect(chips).toContainText("Uber Eats");
  await add("House voucher");
  await expect(service("House voucher")).toBeChecked();
  await page.reload();
  await expect(service("House voucher")).toBeChecked();
  if (combo === "after") {
    await expect(service("DoorDash")).toBeChecked();
    await expect(service("Uber Eats")).not.toBeChecked();
  }
  await shot(page, "used");
});

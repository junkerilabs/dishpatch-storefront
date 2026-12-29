import { expect, test } from "@playwright/test";
const mock = "http://localhost:4010";
test("scratch: does the promo code stay for the next order", async ({ page, request }) => {
  await request.post(`${mock}/test/reset`);
  const add = async () => {
    await page.goto("/menu");
    await page.getByRole("link", { name: "Add Chicken momo" }).click();
    const sheet = page.getByRole("dialog", { name: "Chicken momo" });
    await sheet.getByRole("button", { name: /Add to order/ }).click();
    await expect(sheet).toBeHidden();
    await page.goto("/checkout");
  };
  await add();
  await page.getByRole("textbox", { name: "Promo code" }).fill("MOMO10");
  await page.getByRole("button", { name: "Apply" }).click();
  const total = page.getByTestId("total").filter({ visible: true });
  await expect(total).toHaveText("$12.15");
  await page.getByLabel("Full name").fill("Asha Rai");
  await page.getByLabel("Email").fill("asha@example.test");
  await page.getByLabel("Mobile number").fill("+12175550123");
  await page.getByRole("button", { name: /Place pickup order/ }).click();
  await expect(page).toHaveURL(/\/orders\/lookup/);
  await add();
  await page.waitForTimeout(3000);
  console.log("PROMO second order total:", await total.textContent(), "applied:", await page.getByText("MOMO10 applied").filter({ visible: true }).count());
});

import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "../check-page";
import { accounts, asOwner, password, pressSignIn } from "./backend";

// KAN-508 and KAN-509 against the real backend: who may take a dish off that
// the kitchen has, and the cash tips of a shift.

async function signIn(page: Page, path: string) {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await page.goto(path);
}

test("the owner says whether taking a sent dish off needs a manager", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  const [{ id }] = (await (await request.get("/api/v1/locations")).json())
    .content;
  const needed = async () => {
    const read = await request.get(
      `/api/v1/admin/locations/${id}/take-off-approval`,
      { headers: await asOwner(request) },
    );
    return (await read.json()).needed;
  };
  await signIn(page, `/admin/settings?location=${id}&tab=devices`);
  const card = page.getByRole("region", { name: "Dishes taken off" });
  const pin = card.getByRole("switch");
  await expect(pin).toBeChecked();
  await checkPage(page, "taken-off-dishes");
  await pin.click();
  await expect(card).toContainText("Staff take sent dishes off by themselves");
  expect(await needed()).toBe(false);
  await page.reload();
  await expect(pin).not.toBeChecked();
  await pin.click();
  await expect(card).toContainText("Staff need a manager’s PIN for it now.");
  expect(await needed()).toBe(true);
  expect(problems).toEqual([]);
});

test("a shift keeps its cash tips, and a correction keeps what was there before", async ({
  page,
}) => {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7) - 7);
  const week = day.toISOString().slice(0, 10);
  await signIn(page, `/admin/time-sheets?week=${week}`);
  const rules = page.getByRole("region", { name: "How hours are counted" });
  await expect(rules).toContainText("Cash tips");

  await page.getByRole("button", { name: "Add a shift" }).click();
  const add = page.getByRole("dialog", { name: "Add a shift" });
  await add.getByLabel("Who worked").selectOption({ label: "Demo Staff" });
  await add.getByLabel("Day").fill(week);
  await add.getByLabel("Clocked in").fill("10:00");
  await add.getByLabel("Clocked out").fill("15:00");
  await add.getByLabel("Cash tips").fill("24.50");
  await add.getByLabel("Why?").fill("The till was off");
  await add.getByRole("button", { name: "Add the shift" }).click();
  await expect(page.getByText("The shift was added.")).toBeVisible();
  const shifts = page.getByRole("table", { name: "Shifts" });
  await expect(shifts).toContainText("$24.50");

  // An earlier run's shift stays on the list, as a removed one.
  const open = shifts
    .getByRole("row")
    .filter({ hasNotText: "Removed" })
    .getByRole("button", { name: /^Open Demo Staff/ });
  await open.click();
  const shift = page.getByRole("dialog", { name: "Demo Staff" });
  await expect(shift.getByLabel("Cash tips")).toHaveValue("24.50");
  await shift.getByLabel("Cash tips").fill("30");
  await shift.getByLabel("Why?").fill("They counted again");
  await shift.getByRole("button", { name: "Save the times" }).click();
  await expect(page.getByText("The times were corrected.")).toBeVisible();
  await expect(shifts).toContainText("$30.00");
  await checkPage(page, "time-sheet-with-cash-tips");

  await open.click();
  await expect(
    shift.getByRole("region", { name: "Corrections" }),
  ).toContainText("24.50");
  await checkPage(page, "shift-with-cash-tips");
  await shift.getByRole("button", { name: "Remove the shift" }).click();
  await shift.getByLabel("Why is it removed?").fill("Only a test");
  await shift.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByText("The shift was removed.")).toBeVisible();
});

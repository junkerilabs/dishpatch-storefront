import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

test.beforeEach(async ({ request }) => {
  await request.post("http://localhost:4010/test/reset");
});
const signIn = async (page: Page, role: string) => {
  await page.goto("/admin");
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};

test("an owner sees how today is going, each currency apart", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(page, "owner");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  const usd = page.getByRole("region", { name: "Sales in USD" });
  await expect(usd.getByText("$412.50")).toBeVisible();
  await expect(usd.getByText("from $380.00")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Sales in CAD" }).getByText("CA$95.00"),
  ).toBeVisible();
  await expect(page.getByText("Compared to last Friday")).toBeVisible();
  await expect(page.getByText("5 active orders")).toBeVisible();
  await expect(
    usd.getByRole("rowheader", { name: "Chicken momo" }),
  ).toBeVisible();
  // The chart can be read as a table.
  await usd.getByText("View as table").click();
  await expect(
    usd.getByRole("table", { name: "Sales by hour" }).getByText("$214.00"),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await checkPage(page, "admin-dashboard");

  await page.getByRole("button", { name: "7 days" }).click();
  await expect(page).toHaveURL(/period=7/);
  await expect(usd.getByText("$2,890.75")).toBeVisible();
  expect(problems).toEqual([]);
});

test("what waits for a person is on top, each with its one button", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  await request.post("http://localhost:4010/test/new-order", {
    data: { downtown: true, minutesAgo: 12 },
  });
  await request.post("http://localhost:4010/test/printer-goes-offline");
  await signIn(page, "owner");
  const needs = page.getByRole("region", { name: "Action needed" });
  const need = (title: string) =>
    needs.getByRole("listitem").filter({ hasText: title });
  await expect(need("1 order not started")).toContainText("12 min ago");
  await expect(need("Kitchen printer is offline")).toContainText("Downtown");
  await expect(need("sold out")).toContainText("Thukpa");
  await expect(need("2 payments to review")).toContainText("$186.40");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await checkPage(page, "admin-dashboard-needs-you");
  await need("Kitchen printer is offline").getByRole("link").click();
  await expect(page).toHaveURL(/tab=printers/);
  await page.goBack();
  await need("1 order not started").getByRole("link").click();
  await expect(page.getByText("Priya").first()).toBeVisible();
  expect(problems).toEqual([]);
});

const dayIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
// The restaurant is in Chicago. At any hour, one of these has another date.
const farAway = ["Pacific/Kiritimati", "Pacific/Pago_Pago"].find(
  (zone) => dayIn(zone) !== dayIn("America/Chicago"),
);

test.describe("on a device far from the restaurant", () => {
  test.use({ timezoneId: farAway });

  test("today is the restaurant's day", async ({ page }) => {
    const report = page.waitForRequest(/\/orders\/analytics\/summary\?/);
    await signIn(page, "owner");
    const asked = new URL((await report).url()).searchParams;
    expect(asked.get("from")).toBe(dayIn("America/Chicago"));
    expect(asked.get("to")).toBe(dayIn("America/Chicago"));
    await expect(
      page.getByRole("region", { name: "Sales in USD" }).getByText("$412.50"),
    ).toBeVisible();
  });
});

test("staff do not see sales", async ({ page }) => {
  await signIn(page, "staff");
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByText("$412.50")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Dashboard" })).toHaveCount(0);
});

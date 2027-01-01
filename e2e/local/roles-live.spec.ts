import { expect, type Page, test } from "@playwright/test";
import { watch } from "../check-page";
import { accounts, password, pressSignIn } from "./backend";

// Who may open which screen, from the backend's docs/security/permissions.md.
// Written out here, so a change to the admin's own list has to be meant.
const staff = [["Orders", "/admin/orders"]] as const;
const manager = [
  ["Dashboard", "/admin"],
  ...staff,
  ["Menu", "/admin/menu"],
  ["Customers", "/admin/customers"],
  ["Rewards and promos", "/admin/promos"],
  ["Reviews", "/admin/reviews"],
  ["Reports", "/admin/reports"],
  ["Payments", "/admin/payments"],
  ["Website", "/admin/website"],
  ["Settings", "/admin/settings"],
] as const;
const owner = [...manager, ["Activity log", "/admin/activity"]] as const;
const settingsTabs = [
  "location",
  "delivery",
  "printers",
  "stations",
  "devices",
  "emails",
  "fees",
  "plan",
  "team",
  "security",
];
const kitchen = "/admin/orders/kitchen";
const notYours = "This screen is not for your role";

/** Every answer of the backend that refused what a screen asked for. */
function refusals(page: Page) {
  const refused: string[] = [];
  page.on("response", (response) => {
    const { pathname, search } = new URL(response.url());
    if (pathname.startsWith("/api/v1/") && response.status() >= 400)
      refused.push(
        `${response.status()} ${response.request().method()} ${pathname}${search}`,
      );
  });
  return refused;
}

/**
 * Waits until half a second passed with no question to the backend open. The
 * stream of order events stays open, so "networkidle" never comes.
 */
function quiet(page: Page) {
  const open = new Set<unknown>();
  let last = Date.now();
  const asks = (url: string) => {
    const { pathname } = new URL(url);
    return pathname.startsWith("/api/v1/") && !/[-/]events$/.test(pathname);
  };
  page.on("request", (sent) => {
    if (asks(sent.url())) open.add(sent);
  });
  const done = (sent: unknown) => {
    if (open.delete(sent)) last = Date.now();
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  return () =>
    expect
      .poll(() => open.size === 0 && Date.now() - last > 500, {
        timeout: 15_000,
      })
      .toBe(true);
}

async function signIn(page: Page, email: string) {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
}

for (const [role, email, mine] of [
  ["staff", accounts.staff, staff],
  ["a manager", accounts.manager, manager],
  ["an owner", accounts.owner, owner],
] as const)
  test(`${role} opens every screen that is theirs, and no other`, async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const problems = watch(page);
    await signIn(page, email);
    // From here on: a page asks "who is this" before anyone signs in.
    const refused = refusals(page);
    const settled = quiet(page);
    const paths = new Set<string>(mine.map(([, path]) => path));

    for (const [name, path] of owner) {
      await page.goto(path);
      const main = page.getByRole("main");
      if (paths.has(path))
        await expect(
          main.getByRole("heading", { level: 1, name, exact: true }),
        ).toBeVisible();
      // The dashboard is the front door: staff are taken to their orders.
      else if (path === "/admin")
        await expect(page).toHaveURL(/\/admin\/orders$/);
      else await expect(main.getByText(notYours)).toBeVisible();
      await settled();
      expect(refused, `${name} for ${role}`).toEqual([]);
    }
    for (const tab of settingsTabs) {
      await page.goto(`/admin/settings?tab=${tab}`);
      if (paths.has("/admin/settings"))
        await expect(
          page.getByRole("heading", { level: 1, name: "Settings" }),
        ).toBeVisible();
      else await expect(page.getByText(notYours)).toBeVisible();
      await settled();
      expect(refused, `Settings, ${tab}, for ${role}`).toEqual([]);
    }
    // The kitchen's tablet is for everyone who works there.
    await page.goto(kitchen);
    await expect(
      page.getByRole("switch", { name: "Sound for new orders" }),
    ).toBeVisible();
    await settled();
    expect(refused, `the kitchen view for ${role}`).toEqual([]);
    expect(problems).toEqual([]);
  });

test("a guest's account opens no screen of the admin", async ({ page }) => {
  await signIn(page, accounts.customer);
  for (const path of [...owner.map(([, path]) => path), kitchen]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: "This page is for restaurant staff" }),
    ).toBeVisible();
  }
});

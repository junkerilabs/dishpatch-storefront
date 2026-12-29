import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

// Support and billing operators open one screen of a restaurant's admin, a
// location's printers (KAN-408). The console and the backend here are the
// stand-ins of admin-operator.spec.ts; the backend refuses these operators
// what the real one refuses them, and keeps a list of it.
const mock = "http://localhost:4010";
const site = "http://demo.localhost:3100";
const downtown = "00000000-0000-4000-8000-000000000009";
const riverside = "00000000-0000-4000-8000-000000000010";

test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

async function openAdmin(page: Page, role: string) {
  await page.goto(
    `${mock}/test/console?role=${role}&admin=${encodeURIComponent(site)}`,
  );
  const [admin] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("button", { name: "Open admin" }).click(),
  ]);
  return admin;
}
const bar = (admin: Page) =>
  admin.getByRole("region", { name: "Operator access" });
const seen = async (page: Page) =>
  (await page.request.get(`${mock}/test/operator-seen`)).json();
const printer = (admin: Page, name: string) =>
  admin
    .getByRole("list", { name: "Printers" })
    .getByRole("listitem")
    .filter({ hasText: name });

for (const [role, name] of [
  ["SUPPORT", "Support"],
  ["BILLING", "Billing"],
]) {
  test(`a ${name.toLowerCase()} operator lands on the printers and sees nothing else`, async ({
    page,
    isMobile,
  }) => {
    const admin = await openAdmin(page, role);
    const problems = watch(admin);
    await expect(printer(admin, "Kitchen printer")).toBeVisible();
    await expect(admin).toHaveURL(`${site}/admin/settings`);
    await expect(bar(admin)).toContainText(name);
    await expect(admin.getByRole("tab")).toHaveText(["Printers"]);
    await checkPage(admin, `admin-operator-printers-${role.toLowerCase()}`);

    // One entry in the menu. The locations are there to pick from, and
    // nothing claims that they are open or closed.
    if (isMobile)
      await admin.getByRole("button", { name: "Open navigation" }).click();
    const menu = isMobile
      ? admin.getByRole("dialog")
      : admin.getByRole("complementary", { name: "Admin" });
    await expect(
      menu.getByRole("navigation", { name: "Sections" }).getByRole("link"),
    ).toHaveText(["Settings"]);
    await expect(admin.getByTestId("open-line")).toHaveCount(0);
    await menu.getByRole("button", { name: /Switch location/ }).click();
    await admin.getByRole("menuitemradio", { name: "Riverside" }).click();
    await expect(
      admin.getByText(/No printer has been added at Riverside/),
    ).toBeVisible();
    await expect(admin).toHaveURL(
      `${site}/admin/settings?location=${riverside}`,
    );

    // The dashboard's address leads to the printers. Another part of
    // Settings, asked for by its address, is not there.
    await admin.goto("/admin");
    await expect(admin).toHaveURL(`${site}/admin/settings`);
    await expect(printer(admin, "Counter")).toBeVisible();
    await admin.goto(`/admin/settings?location=${downtown}&tab=team`);
    await expect(printer(admin, "Counter")).toBeVisible();
    await expect(admin.getByRole("tab")).toHaveText(["Printers"]);

    // Every other address says that it is closed, and asks for nothing.
    for (const path of [
      "/admin/orders",
      "/admin/orders/kitchen",
      "/admin/menu",
      "/admin/customers",
      "/admin/payments",
      "/admin/website",
      "/admin/settings/team/user-1",
      "/admin/settings/locations/new",
      "/admin/activity",
    ]) {
      await admin.goto(path);
      await expect(
        admin.getByText("Your operator role opens only the printers"),
      ).toBeVisible();
      await expect(bar(admin)).toContainText(name);
    }
    await checkPage(
      admin,
      `admin-operator-printers-closed-${role.toLowerCase()}`,
    );
    await admin.getByRole("link", { name: "Go to the printers" }).click();
    await expect(printer(admin, "Kitchen printer")).toBeVisible();

    // The backend refused none of it: nothing was asked that it refuses.
    expect((await seen(page)).refused).toEqual([]);
    expect(problems).toEqual([]);
  });

  test(`a ${name.toLowerCase()} operator sets a printer up, and needs a code and a reason to cut one off`, async ({
    page,
  }) => {
    const admin = await openAdmin(page, role);
    const problems = watch(admin);
    await expect(printer(admin, "Kitchen printer")).toBeVisible();

    // From adding it to its test page, with no question on the way.
    await admin.getByRole("button", { name: "Add a printer" }).click();
    await admin.getByRole("button", { name: "Next: name it" }).click();
    await admin.getByLabel("CPU ID").fill("60A44C3B0A01");
    await admin.getByLabel("Name", { exact: true }).fill("Pass");
    await admin.getByRole("button", { name: "Add the printer" }).click();
    await expect(admin.getByText("Step 3 of 5: Connect it")).toBeVisible();
    await page.request.post(`${mock}/test/printer-connects`, {
      data: { cpuId: "60A44C3B0A01" },
    });
    await admin.getByRole("button", { name: "Print the code again" }).click();
    await expect(admin.getByText(/A new code was sent/)).toBeVisible();
    await admin.getByRole("button", { name: "It printed a code" }).click();
    await admin.getByLabel("Code from the printer").fill("73016645");
    await admin.getByRole("button", { name: "Use this code" }).click();
    await admin.getByRole("button", { name: "Print a test page" }).click();
    await expect(admin.getByText(/A test page was sent to Pass/)).toBeVisible();
    await admin.getByRole("button", { name: "Done" }).first().click();

    await admin.getByLabel("Kitchen tickets per order").selectOption("2");
    await admin.getByRole("button", { name: "Save print settings" }).click();
    await expect(admin.getByText(/^Saved\./)).toBeVisible();
    expect((await seen(page)).changes).toEqual([]);

    // A new login disconnects the printer: a code and a reason first.
    const pass = printer(admin, "Pass");
    const ask = admin.getByRole("dialog", {
      name: "Enter a code and a reason",
    });
    const newLogin = async () => {
      await pass.getByRole("button", { name: "New login for Pass" }).click();
      await admin.getByRole("button", { name: "Make a new login" }).click();
    };
    await newLogin();
    await ask.getByRole("button", { name: "Cancel" }).click();
    await expect(
      pass.getByText(
        "Nothing was changed. This change needs a code and a reason.",
      ),
    ).toBeVisible();
    expect((await seen(page)).changes).toEqual([]);
    await newLogin();
    await ask.getByLabel("Code from your authenticator app").fill("123456");
    await ask.getByLabel("Reason").fill("The printer was swapped");
    await ask.getByRole("button", { name: "Continue" }).click();
    await expect(pass.getByText("stand-in-broker-password")).toBeVisible();

    // Removing it a moment later: the code still counts, the reason is asked.
    await pass.getByRole("button", { name: "Remove Pass" }).click();
    await admin.getByRole("button", { name: "Remove printer" }).click();
    const why = admin.getByRole("dialog", { name: "Give a reason" });
    await why.getByLabel("Reason").fill("Added by mistake");
    await why.getByRole("button", { name: "Continue" }).click();
    await expect(pass).toHaveCount(0);

    const { changes, refused } = await seen(page);
    expect(changes).toEqual([
      {
        change: expect.stringMatching(
          /^POST \/locations\/[^/]+\/printers\/[^/]+\/broker-login$/,
        ),
        reason: "The printer was swapped",
      },
      {
        change: expect.stringMatching(
          /^DELETE \/locations\/[^/]+\/printers\/[^/]+$/,
        ),
        reason: "Added by mistake",
      },
    ]);
    expect(refused).toEqual([]);
    expect(problems).toEqual([]);
  });
}

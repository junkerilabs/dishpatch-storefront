import { expect, type Page, test } from "@playwright/test";
import { checkPage, onPhone, watch } from "./check-page";

// An operator comes into the admin from the console (DS-106). The console
// here is a stand-in page of the mock backend, at the origin the test
// server is told to trust (OPERATOR_CONSOLE_ORIGIN).
const mock = "http://localhost:4010";
const site = "http://demo.localhost:3100";

test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

/** Presses the console's button and answers the admin's window it opens. */
async function openAdmin(page: Page, query = "", origin = mock) {
  await page.goto(
    `${origin}/test/console?admin=${encodeURIComponent(site)}${query}`,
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
const refreshes = async (page: Page) =>
  (await (await page.request.get(`${mock}/test/seen`)).json()).refreshes;

/** A section's link: the sidebar's, or the phone's bottom bar's. */
const section = (admin: Page, name: string) =>
  admin.getByRole("link", { name, exact: true }).filter({ visible: true });

const openOrder = async (admin: Page, number: string) => {
  await section(admin, "Orders").first().click();
  await admin
    .locator("[data-order]")
    .filter({ visible: true, hasText: `#${number}` })
    .getByRole("link", { name: `#${number}` })
    .click();
  await expect(
    admin.getByRole("heading", { level: 1, name: `Order #${number}` }),
  ).toBeVisible();
};

const signInAsOwner = async (page: Page) => {
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill("owner@demo.example");
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
};

test("the console opens the admin, and a bar on every screen says whose session it is", async ({
  page,
}) => {
  const admin = await openAdmin(page);
  const problems = watch(admin);
  await expect(admin.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(bar(admin)).toContainText("Asha Karki");
  await expect(bar(admin)).toContainText("Administrator");
  await expect(bar(admin)).toContainText(
    /Ends at \d{1,2}:\d{2} [AP]M · (59|60) minutes left/,
  );
  await expect(
    bar(admin).getByRole("button", { name: "Leave this restaurant" }),
  ).toBeVisible();
  await checkPage(admin, "admin-operator-dashboard");

  // The code and the token are in no address and in no storage.
  expect(admin.url()).toBe(`${site}/admin`);
  const kept = await admin.evaluate(() =>
    JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      document.cookie,
    ]),
  );
  expect(kept).not.toMatch(/handover-|operator-token-/);
  // The code was traded without anyone's Authorization header.
  expect((await seen(page)).takeOverAuthorization).toEqual([false]);

  // The operator is the person in the sidebar, with no sign-out of their
  // own and no activity log.
  if (!onPhone(page)) {
    const sidebar = admin.getByRole("complementary", { name: "Admin" });
    await expect(sidebar).toContainText("Asha Karki");
    await expect(sidebar).toContainText("Operator");
    await expect(sidebar.getByRole("link", { name: "Settings" })).toBeVisible();
    await expect(
      sidebar.getByRole("link", { name: "Activity log" }),
    ).toHaveCount(0);
  }
  await expect(admin.getByRole("button", { name: "Sign out" })).toHaveCount(0);

  // On the orders screen, and on the kitchen's, which has no sidebar.
  await section(admin, "Orders").first().click();
  await expect(admin.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(bar(admin)).toContainText("Asha Karki");
  // A phone has no link to the kitchen's tablet view: by its address then,
  // which loads the page anew and takes a new code from the console.
  if (onPhone(page)) await admin.goto("/admin/orders/kitchen");
  else await admin.getByRole("link", { name: "Kitchen view" }).click();
  await expect(admin.getByRole("heading", { name: /Kitchen/ })).toBeVisible();
  await expect(bar(admin)).toContainText("Asha Karki");
  await expect(
    bar(admin).getByRole("button", { name: "Leave this restaurant" }),
  ).toBeVisible();
  await checkPage(admin, "admin-operator-kitchen", false);

  // A reload forgets the token, which was only in memory. The window asks
  // the console for a new code and carries on where it was.
  await admin.reload();
  await expect(admin.getByRole("heading", { name: /Kitchen/ })).toBeVisible();
  await expect(bar(admin)).toContainText("Asha Karki");
  expect((await seen(page)).takeOverAuthorization).toEqual(
    onPhone(page) ? [false, false, false] : [false, false],
  );

  // A screen that is closed to operators says so.
  await admin.goto("/admin/activity");
  await expect(bar(admin)).toContainText("Asha Karki");
  await expect(
    admin.getByText("This screen is closed to operators"),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test("a page at another origin cannot hand the admin a code", async ({
  page,
}) => {
  // The same console page, served from an origin the site does not trust.
  // It does not wait to be asked: it sends good codes at the window.
  const admin = await openAdmin(page, "&blind=1", "http://127.0.0.1:4010");
  await expect(
    admin.getByText("Waiting for the console’s code."),
  ).toBeVisible();
  await expect(page.getByText("sent")).toBeVisible();
  await admin.waitForTimeout(1500);
  await expect(
    admin.getByText("Waiting for the console’s code."),
  ).toBeVisible();
  await expect(bar(admin)).toHaveCount(0);
  // No code reached the backend, and the admin never asked that page for one.
  expect((await seen(page)).takeOverAuthorization).toEqual([]);
  await expect(page.getByText("asked")).toHaveCount(0);
  await checkPage(admin, "admin-operator-waiting");
});

test("a code that was used already says so plainly", async ({
  page,
  context,
}) => {
  const { code } = await (
    await page.request.post(`${mock}/test/operator-code`)
  ).json();
  const first = await openAdmin(page, `&code=${code}`);
  await expect(bar(first)).toContainText("Asha Karki");

  const again = await openAdmin(await context.newPage(), `&code=${code}`);
  await expect(
    again.getByRole("heading", { name: "That code no longer works" }),
  ).toBeVisible();
  await expect(again.getByRole("main").getByRole("alert")).toHaveText(
    "A code works once, for a minute. This one was used already or is too old. Go back to the console and open this restaurant’s admin again.",
  );
  await expect(bar(again)).toHaveCount(0);
  await expect(again.getByLabel("Password")).toHaveCount(0);
  await checkPage(again, "admin-operator-used-code");
  // The first window is still the operator's.
  await first.getByRole("link", { name: "Open the orders list" }).click();
  await expect(first.getByRole("heading", { name: "Orders" })).toBeVisible();
});

test("the admin opened without the console takes no code", async ({ page }) => {
  await page.goto("/admin/operator-access");
  await expect(
    page.getByRole("heading", { name: "Open the admin from the console" }),
  ).toBeVisible();
  await expect(page.getByLabel("Password")).toHaveCount(0);
  await checkPage(page, "admin-operator-not-opened");
});

test("a refund and a cancel ask for a fresh code and a reason", async ({
  page,
}) => {
  const admin = await openAdmin(page);
  const problems = watch(admin);
  await openOrder(admin, "A-102");

  // Cancelling asks the order's own question first, as it does for staff.
  await admin.getByRole("button", { name: "Cancel order" }).click();
  const cancel = admin.getByRole("dialog", { name: "Cancel order #A-102?" });
  await cancel.getByLabel("Reason").fill("Out of momo");
  await cancel.getByRole("button", { name: "Cancel order" }).click();

  // Then the operator's: a code from their app, and why.
  const ask = admin.getByRole("dialog", { name: "Enter a code and a reason" });
  await expect(ask).toBeVisible();
  await checkPage(admin, "admin-operator-code-and-reason", false);
  // Closing it sends nothing.
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(ask).toBeHidden();
  await expect(
    admin.getByText(
      "Nothing was changed. This change needs a code and a reason.",
    ),
  ).toBeVisible();
  expect((await seen(page)).changes).toEqual([]);

  await cancel.getByRole("button", { name: "Cancel order" }).click();
  await ask.getByLabel("Code from your authenticator app").fill("000000");
  const reason = "The owner asked – café closed early, 100% back";
  await ask.getByLabel("Reason").fill(reason);
  await ask.getByRole("button", { name: "Continue" }).click();
  await expect(ask).toContainText(
    "That code is not right, or it was used before.",
  );
  expect((await seen(page)).changes).toEqual([]);
  await ask.getByLabel("Code from your authenticator app").fill("123456");
  await ask.getByRole("button", { name: "Continue" }).click();
  await expect(ask).toBeHidden();
  await expect(admin.getByRole("region", { name: "History" })).toContainText(
    "Confirmed → Cancelled",
  );
  // The reason reached the backend whole, percent-encoded on the way.
  const { changes } = await seen(page);
  expect(changes).toHaveLength(1);
  expect(changes[0].change).toMatch(/^PATCH \/orders\/[^/]+\/status$/);
  expect(changes[0].reason).toBe(reason);

  // A refund a moment later: the code still counts, the reason is asked.
  await openOrder(admin, "A-101");
  await admin
    .getByRole("region", { name: /^Refunds?$/ })
    .getByRole("button", { name: "Refund this order" })
    .click();
  await admin.getByRole("button", { name: "Refund $12.50" }).click();
  const why = admin.getByRole("dialog", { name: "Give a reason" });
  await expect(why.getByLabel("Code from your authenticator app")).toHaveCount(
    0,
  );
  await why.getByLabel("Reason").fill("Charged twice");
  await why.getByRole("button", { name: "Continue" }).click();
  await expect(admin.getByRole("region", { name: /^Refunds?$/ })).toContainText(
    "The refund of $12.50 is on its way to the guest's card.",
  );
  expect((await seen(page)).changes[1]).toMatchObject({
    change: expect.stringMatching(/^POST \/orders\/[^/]+\/refunds$/),
    reason: "Charged twice",
  });

  // Five minutes later the backend wants a new code, and gets asked for one.
  await page.request.post(`${mock}/test/operator-code-stale`);
  await openOrder(admin, "A-104");
  await admin.getByRole("button", { name: "Cancel order" }).click();
  const third = admin.getByRole("dialog", { name: /^Cancel order #A-104/ });
  await third.getByLabel("Reason").fill("Guest called");
  await third.getByRole("button", { name: "Cancel order" }).click();
  await why.getByLabel("Reason").fill("Guest called to cancel");
  await why.getByRole("button", { name: "Continue" }).click();
  await expect(ask.getByLabel("Reason")).toHaveValue("Guest called to cancel");
  await ask.getByLabel("Code from your authenticator app").fill("123456");
  await ask.getByRole("button", { name: "Continue" }).click();
  await expect(ask).toBeHidden();
  // The question closes before the change is sent.
  await expect.poll(async () => (await seen(page)).changes).toHaveLength(3);
  expect(problems).toEqual([]);
});

test("an operator sees a location's payment account and payouts, and starts Stripe's set-up with a code and a reason", async ({
  page,
}) => {
  const downtown = "00000000-0000-4000-8000-000000000009";
  const riverside = "00000000-0000-4000-8000-000000000010";
  const admin = await openAdmin(page);
  const problems = watch(admin);
  await expect(bar(admin)).toContainText("Asha Karki");
  // Stripe's own pages are not visited: a stand-in page answers for them.
  await admin.route("https://accounts.stripe.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Stripe</title><h1>Stripe stand-in page</h1>",
    }),
  );

  // The account and the payouts, as the owner sees them (KAN-409). Firefox
  // gives up on an address that is opened while the last page still loads.
  await admin.waitForLoadState("networkidle");
  await admin.goto(`/admin/payments?location=${downtown}`);
  await expect(bar(admin)).toContainText("Asha Karki");
  await expect(admin.getByText("Payouts are on")).toBeVisible();
  await expect(admin.getByRole("region", { name: "Payouts" })).toBeVisible();
  await checkPage(admin, "admin-operator-payments");
  await admin.goto(`/admin/payments/payouts/po_1?location=${downtown}`);
  await expect(
    admin.getByRole("heading", { level: 1, name: /^Payout of / }),
  ).toBeVisible();
  await expect(admin.getByText("Only an owner sees payouts")).toHaveCount(0);

  // A location without an account: the set-up, and not the owner's own
  // existing account.
  await admin.goto(`/admin/payments?location=${riverside}`);
  await expect(admin.getByText("Card payments are not set up")).toBeVisible();
  await expect(
    admin.getByRole("button", {
      name: "Connect a Stripe account you already have",
    }),
  ).toHaveCount(0);
  await expect(
    admin.getByText(
      "Only the owner connects a Stripe account the restaurant already has.",
    ),
  ).toBeVisible();
  await checkPage(admin, "admin-operator-stripe-start");

  // Starting it asks for a code and a reason. Closing the question sends
  // nothing and leaves the page as it was.
  const start = admin.getByRole("button", { name: "Set up with Stripe" });
  await start.click();
  const ask = admin.getByRole("dialog", { name: "Enter a code and a reason" });
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(ask).toBeHidden();
  await expect(start).toBeEnabled();
  expect((await seen(page)).changes).toEqual([]);

  await start.click();
  await ask.getByLabel("Code from your authenticator app").fill("123456");
  await ask.getByLabel("Reason").fill("The owner asked us to start it");
  await ask.getByRole("button", { name: "Continue" }).click();
  await expect(
    admin.getByRole("heading", { name: "Stripe stand-in page" }),
  ).toBeVisible();
  expect((await seen(page)).changes).toEqual([
    {
      change: `POST /admin/locations/${riverside}/payments/onboarding`,
      reason: "The owner asked us to start it",
    },
  ]);

  // Back from Stripe the admin loads anew: the window asks the console for
  // a new code and shows where the set-up stands. Stripe sends people back
  // with a link of its page, which is what keeps the window the console's.
  await admin.evaluate(() =>
    location.assign("http://pay.localhost:3100/settings/payments"),
  );
  await expect(admin).toHaveURL(
    `${site}/admin/payments/stripe?location=${riverside}&back=return`,
  );
  await expect(
    admin.getByRole("heading", { name: "The set-up is not finished yet" }),
  ).toBeVisible();
  await expect(bar(admin)).toContainText("Asha Karki");
  expect(problems).toEqual([]);
});

test("an operator and a staff member in two tabs of one browser stay themselves", async ({
  page,
  context,
}) => {
  // The owner is signed in to the restaurant's admin in this browser.
  const staff = await context.newPage();
  await signInAsOwner(staff);
  const asOwner = staff
    .getByRole("complementary", { name: "Admin" })
    .or(staff.getByRole("dialog"));

  const admin = await openAdmin(page);
  await expect(bar(admin)).toContainText("Asha Karki");
  // The owner's refresh cookie is in this browser. The operator's window
  // does not use it, now or later.
  const renewed = await refreshes(page);

  // The owner's tab is still the owner's: no bar, and their own name.
  await staff.reload();
  await expect(staff.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(bar(staff)).toHaveCount(0);
  if (await staff.getByRole("button", { name: "Open navigation" }).isVisible())
    await staff.getByRole("button", { name: "Open navigation" }).click();
  await expect(asOwner.first()).toContainText("Demo Owner");
  await staff.keyboard.press("Escape");
  const afterReload = await refreshes(page);
  expect(afterReload).toBeGreaterThan(renewed);

  // And the operator's window did not become the owner's when that tab
  // renewed its session and told the site's other tabs.
  await section(admin, "Orders").first().click();
  await expect(admin.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(bar(admin)).toContainText("Asha Karki");
  await expect(admin.getByText("Demo Owner")).toHaveCount(0);

  // The session is ended in the console. The admin closes its screens and
  // says so. It does not show the owner's session, whose cookie it could use.
  await page.request.post(`${mock}/test/operator-end`);
  // The next request finds out: a press on a link, or the orders list
  // looking for new orders by itself, whichever comes first.
  await section(admin, "Menu")
    .first()
    .click({ timeout: 2000 })
    .catch(() => {});
  await expect(
    admin.getByRole("heading", { name: "This operator session has ended" }),
  ).toBeVisible();
  await expect(bar(admin)).toHaveCount(0);
  await expect(admin.getByRole("heading", { name: "Orders" })).toHaveCount(0);
  await expect(admin.getByLabel("Password")).toHaveCount(0);
  await expect(admin.getByText("Demo Owner")).toHaveCount(0);
  await checkPage(admin, "admin-operator-ended");

  // Not after a reload either, with the console gone.
  await page.close();
  await admin.reload();
  await expect(
    admin.getByRole("heading", { name: "Open the admin from the console" }),
  ).toBeVisible();
  await expect(admin.getByText("Demo Owner")).toHaveCount(0);
  await expect(admin.getByLabel("Password")).toHaveCount(0);
  expect(await refreshes(staff)).toBe(afterReload);

  // The owner is still signed in, and signs out as on any day.
  await staff.reload();
  await expect(staff.getByRole("heading", { name: "Orders" })).toBeVisible();
  if (await staff.getByRole("button", { name: "Open navigation" }).isVisible())
    await staff.getByRole("button", { name: "Open navigation" }).click();
  await staff.getByRole("button", { name: "Sign out" }).click();
  await expect(staff.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("leaving ends the session and leaves a staff member signed in", async ({
  page,
  context,
}) => {
  const staff = await context.newPage();
  await signInAsOwner(staff);
  const admin = await openAdmin(page);
  await bar(admin)
    .getByRole("button", { name: "Leave this restaurant" })
    .click();
  await expect(
    admin.getByRole("heading", { name: "You left Namche Kitchen" }),
  ).toBeVisible();
  await expect(bar(admin)).toHaveCount(0);
  expect((await seen(page)).left).toBe(1);
  await checkPage(admin, "admin-operator-left");

  await staff.reload();
  await expect(staff.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(bar(staff)).toHaveCount(0);
});

test("the session ends by itself when its time is up", async ({ page }) => {
  const admin = await openAdmin(page, "&seconds=4");
  await expect(bar(admin)).toContainText("Less than a minute left");
  await expect(
    admin.getByRole("heading", { name: "This operator session has ended" }),
  ).toBeVisible({ timeout: 10_000 });
  await expect(admin.getByRole("heading", { name: "Dashboard" })).toHaveCount(
    0,
  );
});

import { createHmac } from "node:crypto";
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { signOut } from "../admin";
import { checkPage, onPhone, watch } from "../check-page";
import {
  accounts,
  asOwner,
  forgetOwnerToken,
  password,
  pressSignIn,
} from "./backend";

// The sign-in code app against the real backend (DS-111). The test reads the
// key off the page and works out the codes itself, as a phone's app does.

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** A code app holding one key: six digits, a new code every 30 seconds. */
function codeApp(key: string) {
  const bits = [...key.replace(/\s/g, "")]
    .map((letter) => alphabet.indexOf(letter).toString(2).padStart(5, "0"))
    .join("");
  const secret = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)),
  );
  let used = 0;
  return {
    /** The backend takes each code once, and one early or late. */
    async next() {
      const now = () => Math.floor(Date.now() / 30_000);
      const step = Math.max(used + 1, now());
      while (step > now() + 1)
        await new Promise((resolve) => setTimeout(resolve, 500));
      used = step;
      const counter = Buffer.alloc(8);
      counter.writeBigUInt64BE(BigInt(step));
      const hash = createHmac("sha1", secret).update(counter).digest();
      const at = hash[hash.length - 1] & 15;
      const digits = (hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000;
      return `${digits}`.padStart(6, "0");
    },
  };
}

/** Takes the code app off the demo restaurant's staff, whoever has one. */
async function resetStaff(request: APIRequestContext) {
  const headers = await asOwner(request);
  const team = await request.get("/api/v1/admin/users?size=50", { headers });
  const { content } = await team.json();
  for (const { id, email } of content)
    if (email === accounts.staff || email === accounts.manager)
      await request.delete(`/api/v1/admin/users/${id}/authenticator`, {
        headers,
      });
}
test.beforeEach(({ request }) => resetStaff(request));
async function fillSignIn(page: Page, email: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
}

async function openOwnSignIn(page: Page) {
  if (onPhone(page))
    await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Security" }).click();
}

const card = (page: Page, title = "Two-step verification") =>
  page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: title }) });
/** The same part on someone else's page in the team. */
const theirCard = (page: Page) => card(page, "Two-step verification");

test("staff set a code app up, sign in with it, use a recovery code and turn it off", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const problems = watch(page);
  await page.goto("/admin/orders");
  await fillSignIn(page, accounts.staff);
  await pressSignIn(page);
  await openOwnSignIn(page);
  await expect(page).toHaveURL(/\/admin\/account$/);
  await expect(card(page).getByText("Off", { exact: true })).toBeVisible();
  await checkPage(page, "code-app-off");

  // Set up, by keyboard from here to the codes.
  await card(page).getByRole("button", { name: "Set up" }).press("Enter");
  const own = card(page).getByLabel("Password", { exact: true });
  await expect(own).toBeFocused();
  await page.keyboard.type("not-my-password");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Incorrect password.")).toBeVisible();
  await own.fill(password);
  await page.keyboard.press("Enter");
  const picture = page.getByRole("img", {
    name: "QR code for your authentication app",
  });
  await expect(picture).toBeVisible();
  // It is really drawn, and it is the backend's own picture.
  expect(
    await picture.evaluate((image: HTMLImageElement) => image.naturalWidth),
  ).toBeGreaterThan(100);
  expect(await picture.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
  await checkPage(page, "code-app-scan");
  const key = await card(page)
    .getByText(/^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/)
    .innerText();
  const app = codeApp(key);
  const field = page.getByLabel("6-digit code");
  await expect(field).toBeFocused();
  await page.keyboard.type("000000");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Incorrect or used code\./)).toBeVisible();
  await field.focus();
  await page.keyboard.type(await app.next());
  await page.keyboard.press("Enter");

  const list = page.getByRole("region", { name: "Recovery codes" });
  await expect(list).toBeFocused();
  const codes = await list.getByRole("listitem").allInnerTexts();
  expect(codes).toHaveLength(10);
  await checkPage(page, "code-app-recovery-codes");
  const saving = page.waitForEvent("download");
  await list.getByRole("button", { name: "Download" }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toBe("recovery-codes.txt");
  // The key and the codes are nowhere a script or the next person can read.
  const kept = await page.evaluate(() =>
    JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      document.cookie,
      location.href,
      history.state,
    ]),
  );
  for (const secret of [key.replaceAll(" ", ""), ...codes])
    expect(kept).not.toContain(secret);
  await list.getByRole("button", { name: "Done" }).click();
  await expect(card(page).getByText("10 recovery codes left")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(
    card(page).getByRole("button", { name: "Generate recovery codes" }),
  ).toBeFocused();
  await checkPage(page, "code-app-on");
  // The new session holds after a reload.
  await page.reload();
  await expect(card(page).getByText("On", { exact: true })).toBeVisible();

  // Out, and in again with a code from the app.
  await signOut(page);
  await fillSignIn(page, accounts.staff);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByLabel("Code").fill(await app.next());
  await expect(page.getByRole("heading", { name: "Security" })).toBeVisible();

  // Out, and in again with a recovery code, which then no longer counts.
  await signOut(page);
  await fillSignIn(page, accounts.staff);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Use a recovery code" }).click();
  await page.getByLabel("Recovery code").fill(codes[0]);
  await page.keyboard.press("Enter");
  await expect(card(page).getByText("9 recovery codes left")).toBeVisible();

  // New recovery codes: the old ones stop working.
  await card(page)
    .getByRole("button", { name: "Generate recovery codes" })
    .click();
  await page.getByLabel("6-digit code").fill(await app.next());
  await page.getByRole("button", { name: "Generate codes" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(10);
  const fresh = await list.getByRole("listitem").allInnerTexts();
  expect(fresh).not.toContain(codes[1]);
  await list.getByRole("button", { name: "Done" }).click();

  await card(page).getByRole("button", { name: "Turn off" }).click();
  const dialog = page.getByRole("dialog");
  const last = dialog.getByLabel("6-digit code or recovery code");
  await last.fill(codes[1]);
  await dialog.getByRole("button", { name: "Turn off" }).click();
  await expect(dialog.getByText(/^Incorrect or used code\./)).toBeVisible();
  await checkPage(page, "code-app-turn-off", false);
  await last.fill(fresh[0].toLowerCase());
  await dialog.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByText("Two-step verification is off.")).toBeVisible();
  await signOut(page);
  await fillSignIn(page, accounts.staff);
  await pressSignIn(page).catch(() => {});
  await expect(page.getByRole("heading", { name: "Security" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("a manager resets the app of someone who lost their phone", async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  const problems = watch(page);
  // Staff turn theirs on, on their own device.
  const theirs = await browser.newContext();
  const phone = await theirs.newPage();
  await phone.goto(`${test.info().project.use.baseURL}/admin/account`);
  await fillSignIn(phone, accounts.staff);
  await phone.getByRole("button", { name: "Sign in" }).click();
  await turnOn(phone);

  await page.goto("/admin/settings?tab=team");
  await fillSignIn(page, accounts.manager);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: /Staff/ }).first().click();
  await theirCard(page)
    .getByRole("button", { name: "Reset two-step verification" })
    .click();
  await checkPage(page, "code-app-reset", false);
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Reset two-step verification" })
    .click();
  await expect(page.getByText(/Two-step verification reset\./)).toBeVisible();
  await checkPage(page, "code-app-reset-done");
  // A second time there is nothing to take off, and it says so.
  await theirCard(page)
    .getByRole("button", { name: "Reset two-step verification" })
    .click();
  await dialog
    .getByRole("button", { name: "Reset two-step verification" })
    .click();
  await expect(dialog.getByText(/doesn’t use two-step/)).toBeVisible();

  // They are signed out, and sign in with the password alone.
  await phone.reload();
  await fillSignIn(phone, accounts.staff);
  await phone.getByRole("button", { name: "Sign in" }).click();
  await expect(card(phone).getByText("Off", { exact: true })).toBeVisible();
  await theirs.close();
  expect(problems).toEqual([]);
});

/** Sets the signed-in person's code app up, and returns it. */
async function turnOn(page: Page) {
  // The sign-in page's password box has the same name, so wait until it's gone.
  await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0);
  const start = page.getByRole("button", { name: "Set up" });
  const own = page.getByLabel("Password", { exact: true });
  await expect(start.or(own)).toBeVisible();
  if (await start.isVisible()) await start.click();
  await own.fill(password);
  await page.getByRole("button", { name: "Continue" }).click();
  const app = codeApp(
    await page.getByText(/^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/).innerText(),
  );
  await page.getByLabel("6-digit code").fill(await app.next());
  await page.getByRole("button", { name: "Turn on" }).click();
  const list = page.getByRole("region", { name: "Recovery codes" });
  await expect(list.getByRole("listitem")).toHaveCount(10);
  return app;
}

test("where the restaurant asks everyone for a code, staff set theirs up before anything else", async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  // Only an owner with a code app of their own can ask it of everyone.
  const owners = await browser.newContext();
  const office = await owners.newPage();
  await office.goto(
    `${test.info().project.use.baseURL}/admin/settings?tab=security`,
  );
  let token = "";
  office.on("request", (sent) => {
    const now = sent.headers().authorization;
    if (now) token = now;
  });
  await fillSignIn(office, accounts.owner);
  await office.getByRole("button", { name: "Sign in" }).click();
  const app = await turnOn(office);
  await office.getByRole("button", { name: "Done" }).click();
  await expect(card(office).getByText("10 recovery codes left")).toBeVisible();
  const require = async (secondFactorRequired: boolean) => {
    const csrf = (await owners.cookies()).find(({ name }) =>
      name.endsWith("XSRF-TOKEN"),
    );
    const changed = await office.request.put(
      `${test.info().project.use.baseURL}/api/v1/admin/sign-in-settings`,
      {
        headers: { Authorization: token, "X-XSRF-TOKEN": csrf?.value ?? "" },
        data: { secondFactorRequired },
      },
    );
    expect(changed.status(), await changed.text()).toBe(200);
  };
  await require(true);
  try {
    const problems = watch(page);
    await page.goto("/admin/orders");
    await fillSignIn(page, accounts.staff);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("heading", { name: "Set up two-step verification" }),
    ).toBeVisible();
    await checkPage(page, "code-app-needed");
    await turnOn(page);
    await expect(
      page.getByRole("heading", { name: "Recovery codes" }),
    ).toBeVisible();
    await checkPage(page, "code-app-needed-codes");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Orders" }),
    ).toBeVisible();
    await openOwnSignIn(page);
    await expect(
      card(page).getByText(/^Required by your restaurant\./),
    ).toBeVisible();
    await expect(
      card(page).getByRole("button", { name: "Turn off" }),
    ).toHaveCount(0);
    await checkPage(page, "code-app-stays-on");
    expect(problems).toEqual([]);
  } finally {
    await require(false);
    await office.reload();
    await expect(card(office)).toBeVisible();
    await card(office).getByRole("button", { name: "Turn off" }).click();
    const dialog = office.getByRole("dialog");
    await dialog.getByRole("textbox").fill(await app.next());
    await dialog.getByRole("button", { name: "Turn off" }).click();
    await expect(
      office.getByText("Two-step verification is off."),
    ).toBeVisible();
    await owners.close();
    // Turning theirs on ended the owner's other sessions.
    forgetOwnerToken();
    await resetStaff(page.request);
  }
});

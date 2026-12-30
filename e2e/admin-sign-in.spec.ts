import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";
import {
  checkButton,
  guarded,
  standInForTurnstile,
} from "./turnstile-stand-in";

const signIn = async (page: Page, email: string, password = "right") => {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
};

test("the sign-in page shows only the fields and Sign in, in the admin look", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("main")).toHaveText(
    /^\s*Sign in\s*Email\s*Password\s*Sign in\s*Forgot password\?\s*$/,
  );
  // The platform's name, and nowhere its old one.
  await expect(page.getByRole("banner")).toHaveText("coneeko");
  await expect(page.locator("body")).not.toContainText(/dishpatch/i);
  await expect(
    page.getByRole("link", { name: "Go to Namche Kitchen’s site" }),
  ).toHaveAttribute("href", "/");
  // The restaurant's theme plays no part here.
  expect(
    await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
  ).toBe("rgb(246, 242, 233)");
  const button = page.getByRole("button", { name: "Sign in" });
  expect(
    await button.evaluate((b) => getComputedStyle(b).backgroundColor),
  ).toBe("rgb(255, 106, 61)");
  await checkPage(page, "admin-sign-in");
  expect(problems).toEqual([]);
});

for (const role of ["owner", "manager", "staff"])
  test(`the ${role} signs in and reaches the admin`, async ({ page }) => {
    await page.goto("/admin/orders");
    await signIn(page, `${role}@demo.example`);
    await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/orders$/);
    // Nothing of the session is kept where a script could read it later.
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  });

test("a customer account is told the page is for staff, and gets no further", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/orders")) asked.push(request.url());
  });
  await page.goto("/admin");
  await signIn(page, "customer@demo.example");
  await expect(
    page.getByRole("heading", { name: "This page is for restaurant staff" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "customer@demo.example is a guest account. It can order from Namche Kitchen, but it cannot open the admin.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Orders" })).toHaveCount(0);
  expect(asked).toEqual([]);
  await checkPage(page, "admin-staff-only");

  // A reload does not let it in either.
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "This page is for restaurant staff" }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Sign in with a staff account" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Sign in", exact: true }),
  ).toBeVisible();
});

test("a wrong email and a wrong password get the same message", async ({
  page,
}) => {
  await page.goto("/admin");
  await signIn(page, "owner@demo.example", "wrong");
  const message = page.getByText(
    "That email and password don’t match. Check both and try again.",
  );
  await expect(message).toBeVisible();
  await expect(page.getByLabel("Password")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await checkPage(page, "admin-sign-in-wrong");
  await signIn(page, "nobody@demo.example", "wrong");
  await expect(message).toBeVisible();
  // An account with a second step is asked for its code only once the
  // password is right: a wrong one gets the same answer as anyone else.
  await signIn(page, "twostep@demo.example", "wrong");
  await expect(message).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Code", { exact: true })).toHaveCount(0);
  await expect(page.getByText("INVALID_CREDENTIALS")).toHaveCount(0);
});

test("an account with a second step is asked for its code: a wrong one, then the right one", async ({
  page,
}) => {
  const problems = watch(page);
  const sent: { code?: string }[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/v1/auth/login"))
      sent.push(request.postDataJSON());
  });
  await page.goto("/admin/orders");
  await signIn(page, "twostep@demo.example");
  await expect(
    page.getByRole("heading", { name: "Enter your code" }),
  ).toBeVisible();
  const code = page.getByLabel("Code", { exact: true });
  await expect(code).toBeFocused();
  await checkPage(page, "admin-sign-in-code");

  // The sixth digit sends it.
  await code.pressSequentially("000000");
  await expect(
    page.getByText(
      "That code is not right, or its time ran out. Try a new code.",
    ),
  ).toBeVisible();
  await expect(code).toHaveValue("");
  await expect(page.getByText("INVALID_SECOND_FACTOR_CODE")).toHaveCount(0);
  await checkPage(page, "admin-sign-in-code-wrong");

  await code.pressSequentially("123456");
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/orders$/);
  expect(sent.map((body) => body.code)).toEqual([
    undefined,
    "000000",
    "123456",
  ]);
  // Neither the password nor the code is kept where a script could read it.
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  expect(problems).toEqual([]);
});

test("a recovery code gets in when the phone is not at hand", async ({
  page,
}) => {
  await page.goto("/admin");
  await signIn(page, "twostep@demo.example");
  await page.getByRole("button", { name: "Use a recovery code" }).click();
  await checkPage(page, "admin-sign-in-recovery");
  await page.getByLabel("Recovery code").fill("wrong-code");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByText(
      "That recovery code is not right, or it was used before. Check it and try again.",
    ),
  ).toBeVisible();
  await page.getByLabel("Recovery code").fill("k7m2-p9xq-4tzw");
  await page.getByLabel("Recovery code").press("Enter");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});

test("too many tries shows when to try again", async ({ page }) => {
  await page.goto("/admin");
  await signIn(page, "owner@demo.example", "too-many");
  await expect(
    page.getByRole("alert").filter({ hasText: "Too many tries" }),
  ).toHaveText("Too many tries. You can try again in 2 minutes.");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeDisabled();
  await checkPage(page, "admin-sign-in-wait");
});

test("a forgotten password: ask for the link, then choose a new one", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/admin");
  await page.getByLabel("Email").fill("owner@demo.example");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(
    page.getByRole("heading", { name: "Reset your password" }),
  ).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("owner@demo.example");
  await checkPage(page, "admin-forgot");
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();

  await page.goto("/admin/reset-password?token=good-token");
  await expect(
    page.getByRole("heading", { name: "Choose a new password" }),
  ).toBeVisible();
  await checkPage(page, "admin-new-password");
  await page.getByLabel("New password", { exact: true }).fill("a new long one");
  await page.getByLabel("New password again").fill("a new long one");
  await page.getByRole("button", { name: "Save the new password" }).click();
  await expect(
    page.getByRole("heading", { name: "Password changed" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in", exact: true }),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test("a used reset link says so", async ({ page }) => {
  await page.goto("/admin/reset-password?token=used");
  await page.getByLabel("New password", { exact: true }).fill("a new long one");
  await page.getByLabel("New password again").fill("a new long one");
  await page.getByRole("button", { name: "Save the new password" }).click();
  await expect(
    page.getByRole("heading", { name: "This link no longer works" }),
  ).toBeVisible();
  // The token is not passed on to any other site.
  expect(
    await page.evaluate(
      () =>
        document.querySelector<HTMLMetaElement>('meta[name="referrer"]')
          ?.content,
    ),
  ).toBe("no-referrer");
});

test("with the bot check on, staff do it at every sign-in, and again for the code", async ({
  page,
}) => {
  const problems = watch(page);
  await standInForTurnstile(page);
  await page.goto(`${guarded}/admin/orders`);
  const check = checkButton(page);
  const send = page.getByRole("button", { name: "Sign in", exact: true });
  await expect(check).toBeVisible();
  await expect(page.getByRole("main")).toHaveText(
    /^\s*Sign in\s*Email\s*Password\s*Sign in\s*Forgot password\?\s*$/,
  );
  await checkPage(page, "admin-sign-in-check");
  await page.getByLabel("Email").fill("twostep@demo.example");
  await page.getByLabel("Password").fill("right");
  await expect(send).toBeDisabled();
  await check.click();
  await send.click();
  await expect(
    page.getByRole("heading", { name: "Enter your code" }),
  ).toBeVisible();
  await checkPage(page, "admin-sign-in-code-check");
  // The code can be typed first: it goes once the check is done.
  await page.getByLabel("Code", { exact: true }).pressSequentially("123456");
  await expect(send).toBeDisabled();
  await check.click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("with the bot check on, staff do it to ask for a reset link", async ({
  page,
}) => {
  const problems = watch(page);
  await standInForTurnstile(page);
  await page.goto(`${guarded}/admin`);
  await page.getByLabel("Email").fill("owner@demo.example");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  const send = page.getByRole("button", { name: "Send the link" });
  await send.click();
  await checkButton(page).click();
  await send.click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

// No stand-in here: Cloudflare's own script and frame, with the key it
// publishes for tests, which lets everyone through. It shows that the pages'
// security rules let the real check run.
for (const path of ["/admin", "/sign-in"])
  test(`Cloudflare's own check runs on ${path}`, async ({ page }) => {
    await page.goto(`${guarded}${path}`);
    await page.getByLabel("Email").fill("owner@demo.example");
    await page.getByLabel("Password", { exact: true }).fill("right");
    const sent = page.waitForRequest("**/api/v1/auth/login");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    expect((await sent).headers()["x-turnstile-token"]).toBeTruthy();
  });

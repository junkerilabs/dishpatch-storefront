import { expect, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";
import { guarded, standInForTurnstile } from "./turnstile-stand-in";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

const onePixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const themes = [
  "himal",
  "corner",
  "table",
  "marquee",
  "stack",
  "smoke",
  "forno",
  "comal",
  "saigon",
  "kaito",
  "tamarind",
  "lantern",
  "pantry",
  "bakehouse",
  "sprout",
  "detour",
  "olea",
  "tiffin",
  "dum",
  "chowk",
];

test("a guest with a full cart registers, signs in and is back at checkout", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await page.goto("/menu");
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();

  // Signing in is a page of its own: its fields, its button and short links.
  await page.goto("/sign-in?next=/checkout");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
  const signIn = page.getByRole("form", { name: "Sign in" });
  await expect(signIn).toHaveText(
    /^\s*Sign in\s*Email\s*Password\s*Show\s*Forgot password\?\s*Sign in\s*New here\?\s*Create an account\s*In a hurry\?\s*Order as a guest\s*$/,
  );
  await expect(page.getByLabel("Full name")).toHaveCount(0);
  await checkPage(page, "guest-sign-in");
  if (boardsDir()) await besideBoard(browser, page, "ThemeHimalAuth", "auth");

  // Creating an account is another page, told where the guest came from.
  await signIn.getByRole("link", { name: "Create an account" }).click();
  await expect(page).toHaveURL(/\/register\?next=%2Fcheckout$/);
  const create = page.getByRole("form", { name: "Create an account" });
  await expect(create).toHaveText(
    /^\s*Create an account\s*Full name\s*Email\s*Password\s*Show\s*At least 8 characters\.\s*Create account\s*(By creating an account you agree to our [^.]+\.\s*)?Have an account\?\s*Sign in\s*In a hurry\?\s*Order as a guest\s*$/,
  );
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
    "content",
    /noindex/,
  );
  await checkPage(page, "guest-register");
  // Not offered, because the backend has none of them.
  await expect(
    page.getByText(
      /sign-in link|Mobile number|offers by email|Keep me signed in/i,
    ),
  ).toHaveCount(0);

  await create.getByLabel("Full name").fill("Asha Rai");
  await create.getByLabel("Email").fill("customer@demo.example");
  await create.getByLabel("Password", { exact: true }).fill("short");
  await expect(create.getByLabel("Password", { exact: true })).toHaveAttribute(
    "autocomplete",
    "new-password",
  );
  // The password can be shown.
  await create.getByRole("button", { name: "Show password" }).click();
  await expect(create.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "text",
  );
  await create.getByLabel("Password", { exact: true }).fill("long enough 1");
  await create.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Check your email" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText("customer@demo.example");
  expect(
    (await (await page.request.get(`${mock}/test/orders-placed`)).json())
      .registered,
  ).toEqual(["customer@demo.example"]);
  await checkPage(page, "guest-register-sent");

  // Back to signing in, still knowing where they came from: a wrong
  // password, then the right one.
  await page
    .getByRole("region", { name: "Check your email" })
    .getByRole("link", { name: "Sign in" })
    .click();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fcheckout$/);
  await signIn.getByLabel("Email").fill("customer@demo.example");
  await signIn.getByLabel("Password", { exact: true }).fill("wrong");
  await signIn.getByRole("button", { name: "Sign in" }).click();
  await expect(
    signIn.getByText(
      "That email and password don’t match. Check both and try again.",
    ),
  ).toBeVisible();
  await signIn.getByLabel("Password", { exact: true }).fill("right");
  await signIn.getByRole("button", { name: "Sign in" }).click();

  // Back where they came from, with the cart kept and the order under their account.
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByText("1 ×")).toBeVisible();
  await expect(page.getByText("Demo Customer")).toBeVisible();
  await expect(page.getByLabel("Full name")).toBeHidden();
  await expect(page.getByText("signed in as Demo")).toBeVisible();
  expect(problems).toEqual([]);
});

test("an unknown email and a wrong password get exactly the same answer", async ({
  page,
}) => {
  await page.goto("/sign-in");
  const signIn = page.getByRole("form", { name: "Sign in" });
  const said: string[] = [];
  for (const email of ["nobody@demo.example", "customer@demo.example"]) {
    await signIn.getByLabel("Email").fill(email);
    await signIn.getByLabel("Password", { exact: true }).fill("wrong");
    await signIn.getByRole("button", { name: "Sign in" }).click();
    await expect(
      signIn.getByLabel("Password", { exact: true }),
    ).toHaveAttribute("aria-invalid", "true");
    await expect(signIn.getByRole("button", { name: "Sign in" })).toBeEnabled();
    said.push(await signIn.innerText());
    await page.reload();
  }
  expect(said[0]).toContain(
    "That email and password don’t match. Check both and try again.",
  );
  expect(said[1]).toBe(said[0]);
});

for (const theme of themes)
  test(`in the ${theme} theme a guest goes back to where they came from, from sign in and from register`, async ({
    page,
  }) => {
    // The test restaurant's photos have no real address.
    await page.route("https://photos.test/**", (route) =>
      route.fulfill({ contentType: "image/png", body: onePixel }),
    );
    const problems = watch(page);
    const site = `http://${theme}-demo.localhost:3100`;
    const signIn = page.getByRole("form", { name: "Sign in" });
    const create = page.getByRole("form", { name: "Create an account" });

    // From register: the link to sign in carries the place on.
    await page.goto(`${site}/register?next=/account/orders`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Create an account",
    );
    await checkPage(page, `${theme}-register`);
    await create.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount%2Forders$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
    // And over to register and back again, it is still known.
    await signIn.getByRole("link", { name: "Create an account" }).click();
    await expect(page).toHaveURL(/\/register\?next=%2Faccount%2Forders$/);
    await create.getByRole("link", { name: "Sign in" }).click();
    await signIn.getByLabel("Email").fill("customer@demo.example");
    await signIn.getByLabel("Password", { exact: true }).fill("right");
    await signIn.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(new RegExp(`${theme}-demo.*/account/orders$`));
    await expect(
      page.getByRole("region", { name: "Past orders" }),
    ).toBeVisible();

    // Signed in already: the register page sends them straight back too.
    await page.goto(`${site}/register?next=/account`);
    await expect(page).toHaveURL(/\/account$/);
    expect(problems).toEqual([]);
  });

test("a crafted address cannot send a guest to another site", async ({
  page,
}) => {
  await page.goto("/sign-in?next=https://evil.example/");
  const signIn = page.getByRole("form", { name: "Sign in" });
  await signIn.getByLabel("Email").fill("customer@demo.example");
  await signIn.getByLabel("Password", { exact: true }).fill("right");
  await signIn.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/demo\.localhost:3100\/$/);
});

test("with the bot check on, a guest does it to register and at every sign-in", async ({
  page,
}) => {
  const problems = watch(page);
  await standInForTurnstile(page);
  const check = page.getByRole("button", { name: "Verify you are human" });

  await page.goto(`${guarded}/register`);
  const create = page.getByRole("form", { name: "Create an account" });
  const createButton = create.getByRole("button", { name: "Create account" });
  await create.getByLabel("Full name").fill("Asha Rai");
  await create.getByLabel("Email").fill("customer@demo.example");
  await create.getByLabel("Password", { exact: true }).fill("long enough 1");
  await expect(check).toBeVisible();
  await expect(createButton).toBeDisabled();
  await checkPage(page, "guest-register-check");
  await check.click();
  await createButton.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Check your email" }),
  ).toBeVisible();

  await page.goto(`${guarded}/sign-in?next=/menu`);
  const signIn = page.getByRole("form", { name: "Sign in" });
  const send = signIn.getByRole("button", { name: "Sign in" });
  // The check is there before anything was tried, with no words around it.
  await expect(check).toBeVisible();
  await expect(signIn).toHaveText(
    /^\s*Sign in\s*Email\s*Password\s*Show\s*Forgot password\?\s*Verify you are human\s*Sign in\s*New here\?\s*Create an account\s*In a hurry\?\s*Order as a guest\s*$/,
  );
  await checkPage(page, "guest-sign-in-check");
  await signIn.getByLabel("Email").fill("customer@demo.example");
  await signIn.getByLabel("Password", { exact: true }).fill("wrong");
  await expect(send).toBeDisabled();
  await check.click();
  await send.click();
  await expect(
    signIn.getByText(
      "That email and password don’t match. Check both and try again.",
    ),
  ).toBeVisible();
  // It counts for one try, so the next one needs it again.
  await expect(send).toBeDisabled();
  await signIn.getByLabel("Password", { exact: true }).fill("right");
  await check.click();
  await send.click();
  await expect(page).toHaveURL(/\/menu$/);
  expect(problems).toEqual([]);
});

for (const path of ["/sign-in", "/register", "/admin"])
  test(`the bot check fits a narrow phone on ${path}`, async ({ page }) => {
    await standInForTurnstile(page);
    for (const width of [390, 360, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${guarded}${path}`);
      const check = page.getByRole("button", { name: "Verify you are human" });
      await expect(check).toBeVisible();
      const form = page.locator("form").filter({ has: check });
      const inner = await check.boundingBox();
      const outer = await form.boundingBox();
      expect(inner && outer, `${width} px`).toBeTruthy();
      if (!inner || !outer) continue;
      expect(inner.x, `${width} px`).toBeGreaterThanOrEqual(outer.x);
      expect(inner.x + inner.width, `${width} px`).toBeLessThanOrEqual(
        outer.x + outer.width,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `${width} px`,
      ).toBeLessThanOrEqual(width);
    }
  });

test("when the bot check cannot load, the page says what to do", async ({
  page,
}) => {
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.abort(),
  );
  await page.goto(`${guarded}/sign-in`);
  const signIn = page.getByRole("form", { name: "Sign in" });
  await signIn.getByLabel("Email").fill("customer@demo.example");
  await signIn.getByLabel("Password", { exact: true }).fill("right");
  await signIn.getByRole("button", { name: "Sign in" }).click();
  await expect(signIn.getByRole("alert")).toContainText(
    "The security check could not load. Reload the page, then try again.",
  );
});

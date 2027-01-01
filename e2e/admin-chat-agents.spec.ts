import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "./check-page";

// A chat app asks to read a restaurant (KAN-400): from the one address for
// all restaurants, through the owner's sign-in and answer, back to the app.

test.beforeEach(({ request }) =>
  request.post("http://localhost:4010/test/reset"),
);

const query = `?${new URLSearchParams({
  response_type: "code",
  client_id: "ChatGPT",
  redirect_uri: "https://chatgpt.example/callback",
  scope: "restaurant:read",
  state: "a/b c",
  code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  code_challenge_method: "S256",
})}`;
const connect = `/admin/connect${query}`;
const security = "/admin/settings?tab=security";

const signIn = async (page: Page, role = "owner") => {
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};
/** The chat app's own page is not visited: a stand-in answers for it. */
const standIn = (page: Page) =>
  page.route("https://chatgpt.example/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Chat</title><h1>Back in the chat app</h1>",
    }),
  );
const chatAgents = (page: Page) =>
  page.getByRole("region", { name: "Chat agents" });
const theSwitch = (page: Page) =>
  page.getByRole("switch", { name: "Chat agents" });
const turnOn = async (page: Page) => {
  await page.goto(security);
  await signIn(page);
  await theSwitch(page).click();
  await expect(theSwitch(page)).toHaveAttribute("aria-checked", "true");
};
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test("an owner turns chat agents on, lets one in and disconnects it", async ({
  page,
}) => {
  const problems = watch(page);
  await standIn(page);
  await page.goto(security);
  await signIn(page);
  await expect(theSwitch(page)).toHaveAttribute("aria-checked", "false");
  await checkPage(page, "admin-chat-agents-off");
  await theSwitch(page).click();
  await expect(page.getByText("No chat agent is connected.")).toBeVisible();

  // The chat app sends them to the address all restaurants share.
  await page.goto(`http://pay.localhost:3100/connect${query}`);
  await expect(
    page.getByRole("heading", { name: "Which restaurant?" }),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "chat-agent-which-restaurant");
  const address = page.getByLabel("Your restaurant’s website");
  await address.fill("nowhere.localhost:3100");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByText(/No restaurant is at this address/),
  ).toBeVisible();
  await address.fill("demo.localhost:3100");
  await page.getByRole("button", { name: "Continue" }).click();

  // On their own site they are signed in already.
  await expect(
    page.getByRole("heading", { name: /^Let ChatGPT read / }),
  ).toBeVisible();
  expect(new URL(page.url()).host).toBe("demo.localhost:3100");
  await expect(page.getByText("chatgpt.example")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "chat-agent-approve");
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Back in the chat app" }),
  ).toBeVisible();
  const back = new URL(page.url()).searchParams;
  expect(back.get("code")).toBe("one-time-code");
  // What the app sent for itself comes back letter for letter.
  expect(back.get("state")).toBe("a/b c");

  await page.goto(security);
  const connected = page.getByRole("table", { name: "Connected chat agents" });
  await expect(connected).toContainText("ChatGPT");
  await expect(connected).toContainText("Demo Owner");
  await expect(connected).toContainText("Not yet");
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-chat-agents-on");
  await page
    .getByRole("button", {
      name: "Disconnect ChatGPT, connected by Demo Owner",
    })
    .click();
  const dialog = page.getByRole("dialog", { name: "Disconnect ChatGPT?" });
  await expect(dialog).toBeVisible();
  await checkPage(page, "admin-chat-agents-disconnect", false);
  await dialog.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByText("No chat agent is connected.")).toBeVisible();
  await expect(theSwitch(page)).toBeFocused();
  expect(problems).toEqual([]);
});

test("someone who is not signed in signs in first, and the request is still there", async ({
  page,
}) => {
  await standIn(page);
  await turnOn(page);
  await page.context().clearCookies();
  // A restaurant's own address needs nobody to say which restaurant.
  await page.goto(`/connect${query}`);
  await signIn(page, "manager");
  await expect(
    page.getByRole("heading", { name: /^Let ChatGPT read / }),
  ).toBeVisible();
  await expect(page.getByText(/Payouts/)).toHaveCount(0);
  await page.getByRole("button", { name: "Don’t allow" }).click();
  await expect(
    page.getByRole("heading", { name: "Back in the chat app" }),
  ).toBeVisible();
  expect(new URL(page.url()).searchParams.get("error")).toBe("access_denied");

  // The manager sees the switch's state, and nothing was connected.
  await page.goto(security);
  await expect(page.getByText("No chat agent is connected.")).toBeVisible();
  await expect(chatAgents(page)).toContainText("On");
  await expect(theSwitch(page)).toHaveCount(0);
});

test("turning it off disconnects everyone, and nobody can be let in", async ({
  page,
}) => {
  await standIn(page);
  await turnOn(page);
  await page.goto(connect);
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Back in the chat app" }),
  ).toBeVisible();
  await page.goto(security);
  await expect(page.getByText("ChatGPT", { exact: true })).toBeVisible();
  await theSwitch(page).click();
  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(theSwitch(page)).toHaveAttribute("aria-checked", "false");

  await page.goto(connect);
  await expect(
    page.getByRole("heading", { name: /^Chat agents are off at / }),
  ).toBeVisible();
  await checkPage(page, "chat-agent-off");
  await page.getByRole("link", { name: "Settings, Security" }).click();
  await theSwitch(page).click();
  await expect(page.getByText("No chat agent is connected.")).toBeVisible();
});

test("staff, and a link that is not whole, get a plain answer", async ({
  page,
}) => {
  await page.goto(connect);
  await signIn(page, "staff");
  await expect(
    page.getByRole("heading", { name: "Ask an owner or a manager" }),
  ).toBeVisible();
  await checkPage(page, "chat-agent-staff");
  // Another account, on the same request.
  await page.getByRole("button", { name: "Use another account" }).click();
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: /^Chat agents are off at / }),
  ).toBeVisible();
  await page.goto("/admin/connect");
  await expect(
    page.getByRole("heading", { name: "This link does not work" }),
  ).toBeVisible();
  // Nor does staff's own page offer what is not theirs.
  await page.goto("/admin/account");
  await expect(page.getByText("Chat agents")).toHaveCount(0);
});

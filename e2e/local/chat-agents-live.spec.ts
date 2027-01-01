import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { accounts, asOwner, password, pressSignIn } from "./backend";

// KAN-400 against the real backend: a chat app registers itself, the owner
// lets it in, it gets its token, and the token ends when they disconnect it.

const api = process.env.E2E_API_ORIGIN ?? "http://localhost:8080";
const back = "https://chat.example/back";

test("an owner lets a chat app in and disconnects it", async ({
  page,
  request,
}) => {
  const headers = await asOwner(request);
  const settings = "/api/v1/admin/program-access-settings";
  expect(
    (await (await request.get(settings, { headers })).json()).available,
    "Start the backend with PROGRAM_APPROVAL_PAGE=http://localhost:3200/connect",
  ).toBe(true);
  // Off first, which ends whatever an earlier run left behind.
  await request.put(settings, { headers, data: { allowed: false } });

  const registered = await request.post(`${api}/oauth2/register`, {
    data: {
      client_name: "Example chat",
      redirect_uris: [back],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
  });
  const client_id = (await registered.json()).client_id;
  const code_verifier = randomBytes(32).toString("base64url");
  const resource = `${api}/mcp`;
  const authorize = `${api}/oauth2/authorize?${new URLSearchParams({
    response_type: "code",
    client_id,
    redirect_uri: back,
    scope: "restaurant:read",
    state: "a/b c",
    code_challenge: createHash("sha256")
      .update(code_verifier)
      .digest("base64url"),
    code_challenge_method: "S256",
    resource,
  })}`;
  const token = async (form: Record<string, string>) => {
    const answer = await request.post(`${api}/oauth2/token`, {
      form: { client_id, resource, ...form },
    });
    return { status: answer.status(), body: await answer.json() };
  };
  await page.route("https://chat.example/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<h1>Back</h1>" }),
  );

  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.owner);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await page.goto("/admin/settings?tab=security");
  const chat = page.getByRole("switch", { name: "Chat agents" });
  await expect(chat).toHaveAttribute("aria-checked", "false");
  await chat.click();
  await expect(chat).toHaveAttribute("aria-checked", "true");

  await page.goto(authorize);
  await page
    .getByLabel("Your restaurant’s website")
    .fill("demo.localhost:3200");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: /^Let Example chat read / }),
  ).toBeVisible();
  await expect(page.getByText("chat.example", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Back" })).toBeVisible();
  const answer = new URL(page.url()).searchParams;
  expect(answer.get("state")).toBe("a/b c");
  const first = await token({
    grant_type: "authorization_code",
    code: answer.get("code") ?? "",
    redirect_uri: back,
    code_verifier,
  });
  expect(first.status).toBe(200);

  await page.goto("/admin/settings?tab=security");
  await page.getByRole("button", { name: /^Disconnect Example chat/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Disconnect" })
    .click();
  await expect(page.getByText("No chat agent is connected.")).toBeVisible();
  const second = await token({
    grant_type: "refresh_token",
    refresh_token: first.body.refresh_token,
  });
  expect(second.status).toBe(400);
  expect(second.body.error).toBe("invalid_grant");
});

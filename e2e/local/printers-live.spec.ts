import { expect, type Page, test } from "@playwright/test";
import { checkPage, watch } from "../check-page";
import {
  accounts,
  asOwner,
  cancelOrder,
  openAllDay,
  password,
  pressSignIn,
  setCashOnPickup,
} from "./backend";
import { giveFirstLogin, PretendPrinter } from "./pretend-printer";

// DS-73: the printers screen, the real backend and the real local broker. The
// one thing pretended is the printer: a client that signs in to the broker,
// reads its jobs and answers as the printer's manual says. No paper is tried.
test.skip(
  !process.env.E2E_PRINTING,
  "Needs a backend with PRINTING_ENABLED=true, and E2E_PRINTING=1 in .env.e2e",
);

let undo: (() => Promise<unknown>)[] = [];
test.afterEach(async () => {
  for (const step of undo.reverse()) await step();
  undo = [];
});

const inList = (page: Page, name: string) =>
  page
    .getByRole("list", { name: "Printers" })
    .getByRole("listitem")
    .filter({ hasText: name });

test("a new printer goes from its box to a kitchen ticket", async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(300_000);
  const [location] = (await (await request.get("/api/v1/locations")).json())
    .content;
  const printers = `/api/v1/locations/${location.id}/printers`;
  const settings = `/api/v1/locations/${location.id}/printer-settings`;
  const cpuId = `E2E${Date.now().toString(36).toUpperCase()}`;
  const name = `Pass ${cpuId.slice(-4)}`;
  const printer = new PretendPrinter(cpuId);
  undo.push(async () => {
    await printer.switchOff();
    const headers = await asOwner(request);
    const { content } = await (await request.get(printers, { headers })).json();
    for (const one of content)
      if (one.cpuId === cpuId)
        await request.delete(`${printers}/${one.id}`, { headers });
  });

  const problems = watch(page);
  await page.goto("/admin/orders");
  await page.getByLabel("Email").fill(accounts.manager);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await pressSignIn(page);
  await page.goto(`/admin/settings?location=${location.id}&tab=printers`);

  // Added, but with no login yet: the code cannot have reached it.
  await page.getByRole("button", { name: "Add a printer" }).click();
  await page.getByRole("button", { name: "Next: name it" }).click();
  await page.getByLabel("CPU ID").fill(cpuId);
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Add the printer" }).click();
  await expect(page.getByText("Contact Heyord support")).toBeVisible();
  const row = inList(page, name);
  await expect(row.getByText("Not set up", { exact: true })).toBeVisible();

  // Support gives the login, it is typed in, and the printer prints a code.
  await giveFirstLogin(cpuId, "first-login-of-this-run");
  await printer.switchOn("first-login-of-this-run");
  const code = () =>
    /\b(\d{8})\b/.exec(printer.page(/PRINTER CODE/)?.text ?? "")?.[1];
  await expect.poll(code, { timeout: 60_000 }).toBeTruthy();
  const first = code() ?? "";

  // A second code puts the first out of use.
  await page.getByRole("button", { name: "It printed a code" }).click();
  await page.getByRole("button", { name: "Print a new code" }).click();
  await expect(page.getByText(/A new code is printing/)).toBeVisible();
  await expect.poll(code, { timeout: 60_000 }).not.toBe(first);
  const typed = page.getByLabel("Code from the printer");
  await typed.fill(first);
  await page.getByRole("button", { name: "Use this code" }).click();
  await expect(page.getByText(/That code was not accepted/)).toBeVisible();
  await typed.fill(code() ?? "");
  await page.getByRole("button", { name: "Use this code" }).click();

  // The test page, asked for at once: the new printer has not reported in
  // yet, which is no reason to warn about it.
  await expect(page.getByText("Step 5 of 5: Test print")).toBeVisible();
  await page.getByRole("button", { name: "Print a test page" }).click();
  await expect(
    page.getByText(`A test page was sent to ${name}.`),
  ).toBeVisible();
  await expect
    .poll(() => printer.page(/TEST PAGE/)?.text, { timeout: 60_000 })
    .toContain(name);
  await page.getByRole("button", { name: "Done" }).first().click();
  await expect(row.getByText("Online", { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  await expect(row.getByText(/by network cable/)).toBeVisible();
  await checkPage(page, "printers-live");

  // What the printer says is wrong reaches the screen by itself.
  await printer.trouble(0x01 | 0x02);
  await expect(row.getByText(/Put in a new roll/)).toBeVisible({
    timeout: 45_000,
  });
  await expect(row.getByText(/Close the cover until it clicks/)).toBeVisible();
  await printer.trouble(0x08);
  await expect(row.getByText(/when it has cooled/)).toBeVisible({
    timeout: 45_000,
  });
  await printer.trouble(0);
  await expect(row.getByText("Online", { exact: true })).toBeVisible({
    timeout: 45_000,
  });

  // A new login from the row: the old one stops, and this one works.
  await row.getByRole("button", { name: `New login for ${name}` }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Make a new login" })
    .click();
  const next = row.locator("dt:text-is('Password') + dd > span").first();
  await expect(next).toBeVisible();
  const login = (await next.textContent())?.trim() ?? "";
  await printer.switchOff();
  await expect(printer.switchOn("first-login-of-this-run")).rejects.toThrow(
    /refused/,
  );
  await page.reload();
  await expect(row.getByText("Offline", { exact: true })).toBeVisible({
    timeout: 120_000,
  });
  await expect(row.getByText(/Check the power and the network/)).toBeVisible();
  await printer.switchOn(login);
  await expect(row.getByText("Online", { exact: true })).toBeVisible({
    timeout: 45_000,
  });

  // The print settings decide what an order prints.
  const headers = await asOwner(request);
  const before = await request.get(settings, { headers });
  const saved = await before.json();
  undo.push(async () => {
    const again = await asOwner(request);
    const now = await request.get(settings, { headers: again });
    await request.put(settings, {
      headers: { ...again, "If-Match": now.headers().etag ?? "" },
      data: saved,
    });
  });
  await page.getByLabel(/When the order is placed/).check();
  await page.getByLabel("Kitchen tickets per order").selectOption("2");
  await page.getByRole("button", { name: "Save print settings" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();

  const cashWas = await setCashOnPickup(request, location.id, true);
  undo.push(() => setCashOnPickup(request, location.id, cashWas));
  undo.push(await openAllDay(request, location.id));
  const menu = await (
    await request.get(`/api/v1/locations/${location.id}/menu`)
  ).json();
  const dish = menu.categories
    .flatMap((category: { items?: object[] }) => category.items ?? [])
    .find((item: { available: boolean }) => item.available);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/menu?item=${dish.id}`);
  const sheet = guest.getByRole("dialog", { name: dish.name });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await guest.goto("/checkout");
  await guest.getByRole("radio", { name: "Pay at pickup" }).check();
  await guest.getByLabel("Full name").fill(`E2E ${cpuId}`);
  await guest
    .getByLabel("Email", { exact: true })
    .fill("e2e-guest@example.test");
  await guest.getByLabel("Mobile number").fill("+12175550142");
  const placing = guest.waitForResponse(
    (response) =>
      response.url().endsWith("/orders") &&
      response.request().method() === "POST",
  );
  await guest.getByRole("button", { name: /Place pickup order/ }).click();
  const order = await (await placing).json();
  undo.push(() => cancelOrder(request, order.id));
  // The ticket has the dish in capitals, broken where the paper ends. The
  // guest's receipt comes after it on the same printer, and is not counted.
  const plain = (text: string) => text.replace(/\s+/g, " ").toUpperCase();
  const tickets = () =>
    printer.pages.filter(
      ({ text }) =>
        text.includes("*** KITCHEN ***") &&
        text.includes(order.orderNumber) &&
        plain(text).includes(plain(dish.name)),
    ).length;
  await expect.poll(tickets, { timeout: 60_000 }).toBe(2);

  // Printed again from the order, and the order says how that ended.
  await page.goto(`/admin/orders/${order.id}`);
  await page.getByRole("button", { name: "Print ticket again" }).click();
  await expect.poll(tickets, { timeout: 60_000 }).toBe(3);
  await expect(page.getByText(/Last print: Kitchen ticket/)).toBeVisible();

  await page.goto(`/admin/settings?location=${location.id}&tab=printers`);
  await row.getByRole("button", { name: `Remove ${name}` }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove printer" })
    .click();
  await expect(row).toHaveCount(0);
  expect(problems).toEqual([]);
});

import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";
import { dayAhead, dayButton, pickDay } from "../calendar";
import { checkPage, watch } from "../check-page";
import {
  accounts,
  asOwner,
  cancelOrder,
  password,
  pressSignIn,
  setAcceptingOrders,
  setCashOnPickup,
} from "./backend";
import { giveFirstLogin, PretendPrinter } from "./pretend-printer";

// DS-109: a manager turns orders for later on, and a guest picks a time,
// changes it and lets it go, against the real backend. Staff then move the
// order to another time (DS-112).
const mail = process.env.E2E_MAIL_ORIGIN ?? "http://localhost:8025";
/** An address the zone made here covers. */
const home = {
  line1: "1 Main Street",
  city: "Springfield",
  region: "IL",
  postalCode: "62701",
  countryCode: "US",
};

let undo: (() => Promise<unknown>)[] = [];
test.afterEach(async () => {
  for (const step of undo.reverse()) await step();
  undo = [];
});

/** Adds a printer to the location and claims it, with its first login. */
async function addPrinter(request: APIRequestContext, locationId: string) {
  const printers = `/api/v1/locations/${locationId}/printers`;
  const cpuId = `E2E${Date.now().toString(36).toUpperCase()}`;
  const printer = new PretendPrinter(cpuId);
  const headers = await asOwner(request);
  const added = await request.post(printers, {
    headers,
    data: { cpuId, name: `Later ${cpuId.slice(-4)}`, role: "KITCHEN" },
  });
  expect(added.status(), await added.text()).toBeLessThan(300);
  const { id } = await added.json();
  undo.push(async () => {
    await printer.switchOff();
    const again = await asOwner(request);
    await request.delete(`${printers}/${id}`, { headers: again });
  });
  await giveFirstLogin(cpuId, "first-login-of-this-run");
  await printer.switchOn("first-login-of-this-run");
  const code = () =>
    /\b(\d{8})\b/.exec(printer.page(/PRINTER CODE/)?.text ?? "")?.[1];
  if (!code()) await request.post(`${printers}/${id}/claim-code`, { headers });
  await expect.poll(code, { timeout: 60_000 }).toBeTruthy();
  const claimed = await request.post(`${printers}/${id}/claim`, {
    headers,
    data: { code: code() },
  });
  expect(claimed.status(), await claimed.text()).toBeLessThan(300);
  // It counts as online from its next heartbeat on.
  await expect
    .poll(
      async () =>
        (await (await request.get(`${printers}/${id}`, { headers })).json())
          .online,
      { timeout: 30_000 },
    )
    .toBe(true);
  return printer;
}

/** Picks a time on the calendar: its day, its part of the day, and the time. */
async function pickTime(
  within: Page | Locator,
  instant: string,
  timeZone: string,
) {
  const at = new Date(instant);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone }).format(at);
  await pickDay(within, day);
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hourCycle: "h23",
    }).format(at),
  );
  const times = within.getByRole("group", { name: "Time", exact: true });
  await expect(times).toBeVisible();
  const parts = within.getByRole("group", { name: "Part of the day" });
  // A day with few times shows them all at once.
  if (await parts.isVisible())
    await parts
      .getByRole("button", {
        name:
          hour < 5
            ? "After midnight"
            : hour < 12
              ? "Morning"
              : hour < 17
                ? "Afternoon"
                : "Evening",
      })
      .click();
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  })
    .format(at)
    .replace(/\s/g, " ")
    .toLowerCase();
  await times.getByRole("button", { name, exact: true }).click();
}

for (const way of ["pickup", "delivery"] as const)
  test(`a guest picks a later time for ${way}, changes it, and it reaches the kitchen`, async ({
    page,
    browser,
    request,
  }) => {
    test.setTimeout(240_000);
    const [location] = (await (await request.get("/api/v1/locations")).json())
      .content;
    const zone: string = location.timeZone;
    const clock = (instant: string) =>
      new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hour: "numeric",
        minute: "2-digit",
      })
        .format(new Date(instant))
        // Some versions put a narrow space before AM and PM.
        .replace(/\s/g, " ");
    const cashWas = await setCashOnPickup(request, location.id, true);
    undo.push(() => setCashOnPickup(request, location.id, cashWas));
    const menu = await (
      await request.get(`/api/v1/locations/${location.id}/menu`)
    ).json();
    const dish = menu.categories
      .flatMap((category: { items?: object[] }) => category.items ?? [])
      .find((item: { available: boolean }) => item.available);

    // A new location takes orders for as soon as possible only, and the
    // guest has nothing to change.
    const guest = await (
      await browser.newContext({
        baseURL: test.info().project.use.baseURL,
        viewport: page.viewportSize(),
      })
    ).newPage();
    const guestProblems = watch(guest);
    const picker = guest
      .getByRole("button", {
        name: way === "pickup" ? /^Pickup time/ : /^Delivery time/,
      })
      .filter({ visible: true });
    await guest.goto(`/menu?item=${dish.id}`);
    const sheet = guest.getByRole("dialog", { name: dish.name });
    await sheet.getByRole("button", { name: /Add to order/ }).click();
    await expect(sheet).toBeHidden();
    await expect(picker).toHaveCount(0);

    // The manager turns it on.
    const problems = watch(page);
    await page.goto("/admin/orders");
    await page.getByLabel("Email").fill(accounts.manager);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await pressSignIn(page);
    const settings = `/admin/settings?location=${location.id}`;
    await page.goto(settings);
    const ordering = page.getByRole("region", { name: "Ordering" });
    const later = ordering.getByRole("switch", { name: "Orders for later" });
    const save = async () => {
      await ordering.getByRole("button", { name: "Save ordering" }).click();
      await expect(ordering.getByText(/^Saved\./)).toBeVisible();
    };
    await expect(later).toHaveAttribute("aria-checked", "false");
    await later.click();
    // Two weeks for a new location, or what it had when last switched off.
    const { scheduledOrders } = await (
      await request.get(`/api/v1/locations/${location.id}`)
    ).json();
    expect(scheduledOrders.enabled).toBe(false);
    await expect(ordering.getByLabel("Days ahead")).toHaveValue(
      String(scheduledOrders.daysAhead),
    );
    await ordering.getByLabel("Days ahead").fill("5");
    if (way === "delivery") {
      const headers = await asOwner(request);
      const zones = `/api/v1/admin/locations/${location.id}/delivery-zones`;
      const made = await request.post(zones, {
        headers,
        data: {
          name: "E2E around town",
          kind: "AREA",
          boundary: [
            { latitude: 39.7, longitude: -89.8 },
            { latitude: 39.9, longitude: -89.8 },
            { latitude: 39.9, longitude: -89.5 },
            { latitude: 39.7, longitude: -89.5 },
          ],
          deliveryFee: "3.99",
        },
      });
      expect(made.status(), await made.text()).toBeLessThan(300);
      const { id } = await made.json();
      undo.push(async () =>
        request.delete(`${zones}/${id}`, { headers: await asOwner(request) }),
      );
      await ordering.getByRole("switch", { name: "Delivery" }).click();
      await ordering.getByLabel("Cash on delivery").check();
    }
    await save();
    await checkPage(page, `later-admin-${way}`);
    await page.reload();
    await expect(later).toHaveAttribute("aria-checked", "true");
    await expect(ordering.getByLabel("Days ahead")).toHaveValue("5");
    if (way === "delivery") {
      const check = await request.post(
        `/api/v1/locations/${location.id}/delivery-check`,
        { headers: await asOwner(request), data: { address: home } },
      );
      // Off again before leaving, so the next test starts as this one did.
      if (check.status() !== 200) await turnOff();
      test.skip(
        check.status() !== 200,
        "The backend cannot look addresses up: it has no Google Maps key",
      );
    }

    // The guest picks a time on the menu.
    await expect(async () => {
      await guest.goto("/menu");
      if (way === "delivery")
        await guest
          .getByRole("group", { name: "Pickup or delivery" })
          .getByText("Delivery", { exact: true })
          .click({ timeout: 3_000 });
      await expect(picker).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
    await expect(picker).toContainText("As soon as possible");
    const offeredOn = async (day: string): Promise<string[]> =>
      (
        await (
          await request.get(
            `/api/v1/locations/${location.id}/order-times?fulfillment=${way.toUpperCase()}&date=${day}`,
          )
        ).json()
      ).times;
    const tomorrow = dayAhead(1, zone);
    const tomorrows = await offeredOn(tomorrow);
    expect(tomorrows.length).toBeGreaterThan(10);
    const first = tomorrows[2];
    await picker.click();
    const sheetTime = guest.getByRole("dialog", {
      name: way === "pickup" ? "Pickup time" : "Delivery time",
    });
    await pickTime(sheetTime, first, zone);
    await expect(sheetTime).toBeHidden();
    await checkPage(guest, `later-menu-${way}`);

    // The cart says it, and so does checkout.
    const said = (instant: string) =>
      `Tomorrow, ${clock(instant).toLowerCase()}`;
    await guest.goto("/cart");
    await expect(
      guest.getByText(said(first), { exact: true }).first(),
    ).toBeVisible();
    await checkPage(guest, `later-cart-${way}`);
    await guest.goto("/checkout");
    const form = guest.getByRole("form", { name: "Checkout" });
    await expect(form.getByText(said(first), { exact: true })).toBeVisible();

    // They change it there, starting on the day they had.
    const change = guest.getByRole("button", { name: "Change the time" });
    await change.click();
    await expect(dayButton(form, tomorrow)).toHaveAccessibleName(/selected/);
    await expect(
      form.getByRole("button", {
        name: clock(first).toLowerCase(),
        exact: true,
        pressed: true,
      }),
    ).toBeVisible();
    await checkPage(guest, `later-checkout-${way}`);
    const second = tomorrows[4];
    await pickTime(form, second, zone);
    await expect(form.getByText(said(second), { exact: true })).toBeVisible();

    // Back to as soon as possible, and then to the later time again.
    await change.click();
    await guest
      .getByRole("button", { name: "Order for as soon as possible instead" })
      .click();
    await expect(
      form.getByText("As soon as possible", { exact: true }),
    ).toBeVisible();
    await change.click();
    await pickTime(form, second, zone);
    await expect(form.getByText(said(second), { exact: true })).toBeVisible();

    if (way === "delivery") {
      await guest.getByLabel("Street address").fill(home.line1);
      await guest.getByLabel("City").fill(home.city);
      await guest.getByLabel("State or region").fill(home.region);
      await guest.getByLabel("ZIP or postal code").fill(home.postalCode);
      await guest.getByRole("button", { name: "Check this address" }).click();
      await expect(guest.getByText(/Delivery fee \$3\.99/)).toBeVisible();
      await guest.getByRole("radio", { name: "Cash on delivery" }).check();
    } else await guest.getByRole("radio", { name: "Pay at pickup" }).check();
    const name = `Later ${Date.now()}`;
    await guest.getByLabel("Full name").fill(name);
    await guest.getByLabel("Email").fill("e2e-later@example.test");
    await guest.getByLabel("Mobile number").fill("+12175550142");
    const placing = guest.waitForResponse(
      (response) =>
        response.url().endsWith("/orders") &&
        response.request().method() === "POST",
    );
    await guest
      .getByRole("button", { name: new RegExp(`Place ${way} order`) })
      .click();
    const response = await placing;
    expect(response.status(), await response.text()).toBe(201);
    const order = await response.json();
    undo.push(() => cancelOrder(request, order.id));
    expect(Date.parse(order.requestedTime)).toBe(Date.parse(second));

    // The guest's confirmation, on the page and in the email.
    await expect(guest).toHaveURL(/\/orders\/lookup\?token=/);
    await expect(guest.locator("[data-asked-for]")).toHaveText(
      `Scheduled for ${way} tomorrow at ${clock(second)}.`,
    );
    const orderPage = guest.url();
    await checkPage(guest, `later-confirmed-${way}`);
    const mails = async () => {
      const found = await request.get(
        `${mail}/api/v1/search?query=${encodeURIComponent(`"${order.orderNumber}"`)}`,
      );
      const { messages } = await found.json();
      return Promise.all(
        messages.map(async ({ ID }: { ID: string }) => {
          const message = await request.get(`${mail}/api/v1/message/${ID}`);
          const { Subject, Text } = await message.json();
          return `${Subject}\n${Text}`;
        }),
      );
    };
    await expect(async () => {
      expect((await mails()).join("\n")).toMatch(
        new RegExp(
          `${way === "pickup" ? "Pickup" : "Delivery"} on .* at ${clock(second)}`,
        ),
      );
    }).toPass({ timeout: 60_000 });

    // The time went with the order: their next one starts as soon as possible.
    await guest.goto("/menu");
    await expect(picker).toContainText("As soon as possible");

    // Staff: the order's page and the kitchen's view.
    await page.goto(`/admin/orders/${order.id}`);
    await expect(page.getByText("Scheduled order")).toBeVisible();
    await expect(
      page.getByText(`tomorrow at ${clock(second)}`).first(),
    ).toBeVisible();
    await checkPage(page, `later-order-${way}`);
    if (process.env.E2E_PRINTING) {
      const printer = await addPrinter(request, location.id);
      await page.getByRole("button", { name: "Print ticket again" }).click();
      const ticket = () =>
        printer.pages
          .find(
            ({ text }) =>
              text.includes("*** KITCHEN ***") &&
              text.includes(order.orderNumber),
          )
          ?.text.replace(/\s+/g, " ") ?? "";
      await expect
        .poll(ticket, { timeout: 60_000 })
        .toMatch(
          new RegExp(
            `${way === "pickup" ? "READY" : "DELIVER"} BY .*${clock(second)}`,
          ),
        );
      await test.info().attach(`later-ticket-${way}`, {
        body: ticket(),
        contentType: "text/plain",
      });
      // The orders screen says a ticket prints for each order only while the
      // location's settings print one.
      const bar = page.getByRole("region", {
        name: "Sound, pause and printer",
      });
      const copies = async (count: number) => {
        const url = `/api/v1/locations/${location.id}/printer-settings`;
        const headers = await asOwner(request);
        const was = await request.get(url, { headers });
        const saved = await was.json();
        const put = await request.put(url, {
          headers: { ...headers, "If-Match": was.headers().etag ?? "" },
          data: { ...saved, kitchenCopies: count },
        });
        expect(put.status(), await put.text()).toBe(200);
        return saved.kitchenCopies as number;
      };
      const ordersOf = `/admin/orders?location=${location.id}`;
      // A new location prints receipts and no kitchen tickets.
      const copiesWere = await copies(0);
      undo.push(() => copies(copiesWere));
      await page.goto(ordersOf);
      await expect(bar).toContainText("kitchen printer online");
      await expect(bar).not.toContainText("a ticket prints");
      await checkPage(page, `move-bar-no-ticket-${way}`);
      await copies(1);
      await page.goto(ordersOf);
      await expect(bar).toContainText(
        "kitchen printer online, a ticket prints for each one",
      );
      await page.goto(`/admin/orders/${order.id}`);
    }

    // Staff move it to another time the location offers.
    await page.getByRole("button", { name: "Change time" }).click();
    const dialog = page.getByRole("dialog", {
      name: /Change the time of order/,
    });
    await expect(dialog).toContainText(
      `It is for tomorrow at ${clock(second)} now.`,
    );
    await expect(dayButton(dialog, tomorrow)).toHaveAccessibleName(/selected/);
    await expect(
      dialog.getByRole("button", {
        name: `${clock(second).toLowerCase()} now`,
      }),
    ).toBeDisabled();
    // The same times as the guest was offered for that day.
    const third = (await offeredOn(tomorrow))[8];
    if (!third) throw new Error("The backend offered too few times");
    await pickTime(dialog, third, zone);
    await checkPage(page, `move-dialog-${way}`, false);
    await dialog.getByRole("button", { name: "Change time" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByText(
        `This order is now for tomorrow at ${clock(third)}. The customer gets an email.`,
      ),
    ).toBeVisible();
    await checkPage(page, `move-done-${way}`);
    const read = await request.get(`/api/v1/orders/${order.id}`, {
      headers: await asOwner(request),
    });
    expect(Date.parse((await read.json()).requestedTime)).toBe(
      Date.parse(third),
    );
    await expect(async () => {
      const moved = (await mails()).find((one) =>
        one.startsWith(`Your order ${order.orderNumber} has a new time`),
      );
      expect(moved).toContain(clock(third));
    }).toPass({ timeout: 60_000 });
    await guest.goto(orderPage);
    await expect(guest.locator("[data-asked-for]")).toHaveText(
      `Scheduled for ${way} tomorrow at ${clock(third)}.`,
    );

    await page.goto(`/admin/orders/kitchen?location=${location.id}`);
    const row = page.locator("[data-order]").filter({ hasText: name });
    await expect(row.first()).toContainText(`For tomorrow at ${clock(third)}`);
    await checkPage(page, `later-kitchen-${way}`);

    // Switched off, a guest has nothing to pick any more.
    await page.goto(settings);
    await turnOff();
    await expect(async () => {
      await guest.goto("/menu");
      await expect(guest.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(picker).toHaveCount(0, { timeout: 2_000 });
    }).toPass({ timeout: 60_000 });
    expect(problems).toEqual([]);
    expect(guestProblems).toEqual([]);

    async function turnOff() {
      await later.click();
      if (way === "delivery") {
        await ordering.getByRole("switch", { name: "Delivery" }).click();
        await ordering.getByLabel("Cash on delivery").uncheck();
      }
      await save();
    }
  });

test("the home page offers an order only while one can be placed", async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);
  const problems = watch(page);
  const [location] = (await (await request.get("/api/v1/locations")).json())
    .content;
  const cashWas = await setCashOnPickup(request, location.id, true);
  undo.push(() => setCashOnPickup(request, location.id, cashWas));
  const orders = page
    .getByRole("link", { name: /order (pickup|delivery|online)|start order/i })
    .filter({ visible: true });
  const menu = page
    .getByRole("link", { name: "View the menu" })
    .filter({ visible: true });
  /** The storefront and the backend each keep a location for a short while. */
  const home = async (takesOrders: boolean) =>
    expect(async () => {
      await page.goto("/");
      await expect(takesOrders ? orders.first() : menu.first()).toBeVisible({
        timeout: 3_000,
      });
      await expect(takesOrders ? menu : orders).toHaveCount(0);
    }).toPass({ timeout: 90_000 });

  await home(true);

  // Paused for an hour, it is closed now and opens again: it takes orders.
  const closure = `/api/v1/admin/locations/${location.id}/closure`;
  const reopen = async () =>
    request.delete(closure, { headers: await asOwner(request) });
  const paused = await request.post(closure, {
    headers: await asOwner(request),
    data: { until: new Date(Date.now() + 3600_000).toISOString() },
  });
  expect(paused.status(), await paused.text()).toBeLessThan(300);
  undo.push(reopen);
  await expect(async () => {
    const now = await request.get(`/api/v1/locations/${location.id}`);
    expect((await now.json()).openNow).toBe(false);
  }).toPass({ timeout: 60_000 });
  await home(true);
  await reopen();

  // Online orders switched off: nobody can order, now or for later.
  await setAcceptingOrders(request, location.id, false);
  undo.push(() => setAcceptingOrders(request, location.id, true));
  await home(false);
  await checkPage(page, "home-switched-off");
  // The menu says so, and a dish opens to be read, not ordered.
  await page.goto("/menu");
  const off = /This location is not taking online orders right now/;
  await expect(page.locator("[data-no-orders]")).toContainText(off);
  await page.getByRole("link", { name: /^Add / }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(off);
  await expect(
    dialog.getByRole("button", { name: /Add to order/ }),
  ).toHaveCount(0);
  await setAcceptingOrders(request, location.id, true);
  await home(true);

  // No way to pay: the same.
  await setCashOnPickup(request, location.id, false);
  await home(false);
  await checkPage(page, "home-no-way-to-pay");
  expect(problems).toEqual([]);
});

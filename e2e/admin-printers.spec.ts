import { expect, type Page, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";

// The printers here are the stand-in backend's. No real printer and no real
// broker take part: the stand-in plays the printer that connects and prints
// its code.
const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

const downtown = "00000000-0000-4000-8000-000000000009";
const riverside = "00000000-0000-4000-8000-000000000010";
const signIn = async (page: Page, role: string, path: string) => {
  await page.goto(path);
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};
const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
/** With the boards at hand, keeps a step's picture beside the board's. */
const keep = async (page: Page, name: string) => {
  if (!boardsDir()) return;
  const width = page.viewportSize()?.width ?? 1280;
  await page.screenshot({
    path: `test-results/boards/${name}-${width}.png`,
    fullPage: true,
  });
};
const printer = (page: Page, name: string) =>
  page
    .getByRole("list", { name: "Printers" })
    .getByRole("listitem")
    .filter({ hasText: name });

test("an owner sees which printers can print, and what to do about one that cannot", async ({
  page,
  browser,
  request,
}) => {
  const problems = watch(page);
  await signIn(
    page,
    "owner",
    `/admin/settings?location=${downtown}&tab=printers`,
  );
  const kitchen = printer(page, "Kitchen printer");
  await expect(kitchen.getByText("Online")).toBeVisible();
  await expect(kitchen.getByText(/by network cable/)).toBeVisible();
  const counter = printer(page, "Counter");
  await expect(counter.getByText("Offline")).toBeVisible();
  await expect(
    counter.getByText(
      "No contact for 2 hours. Check the power and the network cable.",
    ),
  ).toBeVisible();
  // Orders accept themselves at Downtown, and the screen says what follows.
  await expect(page.getByText(/print at almost the same moment/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-printers");
  if (boardsDir())
    await besideBoard(browser, page, "AdminSettings", "admin-printers");

  // The kitchen printer runs out of paper and its cover is left open.
  await request.post(`${mock}/test/printer`, {
    data: { problems: ["OUT_OF_PAPER", "COVER_OPEN"] },
  });
  await page.reload();
  await expect(
    kitchen.getByText(/Put in a new roll and close the cover\./),
  ).toBeVisible();
  await expect(
    kitchen.getByText(/Close the cover until it clicks\./),
  ).toBeVisible();
  await kitchen.getByRole("button", { name: /Test print/ }).click();
  await expect(
    kitchen.getByText(/The test page was sent, but Kitchen printer may not/),
  ).toBeVisible();
  await request.post(`${mock}/test/printer`, {
    data: { problems: ["OVERHEATED"] },
  });
  await page.reload();
  await expect(kitchen.getByText(/when it has cooled/)).toBeVisible();
  await checkPage(page, "admin-printers-trouble");
  await keep(page, "admin-printers-trouble");

  await request.post(`${mock}/test/printer`, { data: { problems: [] } });
  await page.reload();
  await kitchen.getByRole("button", { name: /Test print/ }).click();
  await expect(
    kitchen.getByText(/A test page was sent to Kitchen printer/),
  ).toBeVisible();
  const pages = await request.get(`${mock}/test/printer-test-pages`);
  expect((await pages.json()).printers).toEqual([
    "Kitchen printer",
    "Kitchen printer",
  ]);
  expect(problems).toEqual([]);
});

test("a manager adds a printer step by step, with a second code after the first runs out", async ({
  page,
  request,
}) => {
  const problems = watch(page);
  await signIn(
    page,
    "manager",
    `/admin/settings?location=${riverside}&tab=printers`,
  );
  await expect(
    page.getByText(/No printer has been added at Riverside/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add a printer" }).click();
  await expect(page.getByText("Step 1 of 5: Plug it in")).toBeVisible();
  await checkPage(page, "admin-printers-add-plug");
  await page.getByRole("button", { name: "Next: name it" }).click();

  // A CPU ID with colons is refused before anything is sent.
  await page.getByLabel("CPU ID").fill("60:A4:4C");
  await page.getByLabel("Name", { exact: true }).fill("Pass");
  await page.getByRole("button", { name: "Add the printer" }).click();
  await expect(page.getByText(/only letters, numbers, - and _/)).toBeVisible();
  await page.getByLabel("CPU ID").fill("60A44C3B0A01");
  await page.getByRole("button", { name: "Add the printer" }).click();

  // The first login is support's to give.
  await expect(page.getByText("Step 3 of 5: Connect it")).toBeVisible();
  await expect(page.getByText("Contact Coneeko support")).toBeVisible();
  await expect(page.getByText("60A44C3B0A01").first()).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-printers-add-support");
  await keep(page, "admin-printers-add-support");
  // It is in the list already, not set up, with no test print yet.
  const pass = printer(page, "Pass");
  await expect(pass.getByText("Not set up", { exact: true })).toBeVisible();
  await expect(pass.getByRole("button", { name: /Test print/ })).toHaveCount(0);

  // Before the printer has connected no code can be right.
  await page.getByRole("button", { name: "It printed a code" }).click();
  await page.getByLabel("Code from the printer").fill("48201937");
  await page.getByRole("button", { name: "Use this code" }).click();
  await expect(page.getByText(/That code was not accepted/)).toBeVisible();

  // Support gives the login, the printer connects and prints its code. By
  // then the first code has run out, so a new one is printed.
  await request.post(`${mock}/test/printer-connects`, {
    data: { cpuId: "60A44C3B0A01" },
  });
  await page.getByRole("button", { name: "Print a new code" }).click();
  await expect(page.getByText(/A new code is printing/)).toBeVisible();
  await page.getByRole("button", { name: "Use this code" }).click();
  await expect(page.getByText(/That code was not accepted/)).toBeVisible();
  await page.getByLabel("Code from the printer").fill("7301 6645");
  await checkPage(page, "admin-printers-add-code");
  await keep(page, "admin-printers-add-code");
  await page.getByRole("button", { name: "Use this code" }).click();

  await expect(page.getByText("Step 5 of 5: Test print")).toBeVisible();
  await page.getByRole("button", { name: "Print a test page" }).click();
  await expect(page.getByText(/A test page was sent to Pass/)).toBeVisible();
  await checkPage(page, "admin-printers-add-test");
  await keep(page, "admin-printers-add-test");
  await page.getByRole("button", { name: "Done" }).first().click();
  await expect(pass.getByText("Online")).toBeVisible();
  const pages = await request.get(`${mock}/test/printer-test-pages`);
  expect((await pages.json()).printers).toEqual(["Pass"]);

  // Left half-way, a printer is finished later from its row.
  await page.getByRole("button", { name: "Add a printer" }).click();
  await page.getByRole("button", { name: "Next: name it" }).click();
  await page.getByLabel("CPU ID").fill("60A44C3B0A02");
  await page.getByLabel("Name", { exact: true }).fill("Bar");
  await page.getByLabel("Customer receipts", { exact: true }).check();
  await page.getByRole("button", { name: "Add the printer" }).click();
  await expect(page.getByText("Step 3 of 5: Connect it")).toBeVisible();
  await page.reload();
  const bar = printer(page, "Bar");
  await bar.getByRole("button", { name: "Finish setting up Bar" }).click();
  await expect(page.getByText("Step 3 of 5: Connect it")).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();

  // A set-up printer gets a new login here; one that is not set up does not.
  await pass.getByRole("button", { name: "New login for Pass" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Make a new login" })
    .click();
  await expect(pass.getByText("printers.example.test")).toBeVisible();
  await expect(pass.getByText(/This is shown once/)).toBeVisible();
  await expect(bar.getByRole("button", { name: /New login/ })).toHaveCount(0);

  await bar.getByRole("button", { name: "Remove Bar" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove printer" })
    .click();
  await expect(bar).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("an owner sets when tickets print, the copies, large text and what a receipt leaves out", async ({
  page,
}) => {
  const problems = watch(page);
  await signIn(
    page,
    "owner",
    `/admin/settings?location=${downtown}&tab=printers`,
  );
  await page.getByLabel(/When the order is accepted/).check();
  await expect(page.getByText(/print at almost the same moment/)).toBeVisible();
  await page.getByLabel("Kitchen tickets per order").selectOption("2");
  await page.getByRole("switch", { name: "Large text for items" }).click();
  await page.getByLabel("Item prices").check();
  await page.getByLabel("Line at the bottom").fill("See you soon");
  await page.getByRole("button", { name: "Save print settings" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await checkPage(page, "admin-printers-settings");

  await page.reload();
  await expect(page.getByLabel(/When the order is accepted/)).toBeChecked();
  await expect(page.getByLabel("Kitchen tickets per order")).toHaveValue("2");
  await expect(
    page.getByRole("switch", { name: "Large text for items" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(page.getByLabel("Item prices")).toBeChecked();
  await expect(page.getByLabel("Line at the bottom")).toHaveValue(
    "See you soon",
  );

  // With no kitchen ticket to print, the orders screen promises none.
  const bar = page.getByRole("region", { name: "Sound, pause and printer" });
  await page.goto(`/admin/orders?location=${downtown}`);
  await expect(bar).toContainText("a ticket prints for each one");
  await page.goto(`/admin/settings?location=${downtown}&tab=printers`);
  await page.getByLabel("Kitchen tickets per order").selectOption("0");
  await page.getByRole("button", { name: "Save print settings" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await page.goto(`/admin/orders?location=${downtown}`);
  await expect(bar).toContainText("kitchen printer online");
  await expect(bar).not.toContainText("a ticket prints");
  await page.goto(`/admin/settings?location=${downtown}&tab=printers`);

  await page.getByLabel(/Only when someone presses Print/).check();
  await expect(page.getByText(/No ticket prints by itself/)).toBeVisible();
  expect(problems).toEqual([]);
});

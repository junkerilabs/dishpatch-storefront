import { expect, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
const offer = {
  id: "00000000-0000-4000-8000-000000000501",
  type: "OFFER",
  placement: "EVERY_PAGE",
  frequency: "ONCE_PER_VISIT",
  priority: 5,
  title: "Momo Monday: two plates for $18",
  body: "Any two momo plates, steamed, fried or jhol.",
  promoCode: "MOMO18",
  button: { label: "Add to my order", path: "/menu" },
};
const alert = {
  id: "00000000-0000-4000-8000-000000000502",
  type: "ALERT",
  placement: "HOME_PAGE",
  frequency: "ONCE",
  priority: 9,
  title: "Closing early today",
  body: "We close at 8 pm tonight for a private event.",
};
const bar = {
  id: "00000000-0000-4000-8000-000000000503",
  type: "BAR",
  placement: "EVERY_PAGE",
  frequency: "ONCE_PER_DAY",
  title: "Free delivery this weekend on orders over $25.",
  button: { label: "Order now", path: "/menu" },
};

test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

test("a guest closes an alert and an offer and does not see them again this visit", async ({
  page,
  request,
  browser,
  browserName,
  isMobile,
}) => {
  await request.post(`${mock}/test/announcements`, {
    data: [offer, alert, bar],
  });
  const problems = watch(page);
  await page.goto("/");

  // The bar, above the header.
  // While a pop-up is open the rest of the page is out of reach, so the bar
  // is found by its mark here and by its role once the pop-ups are closed.
  const shownBar = page.getByRole("complementary", { name: "Announcement" });
  await expect(page.locator("[data-announcement=BAR]")).toContainText(
    "Free delivery this weekend",
  );

  // One pop-up at a time, the highest priority first; focus is inside it and
  // the page behind does not scroll.
  const first = page.getByRole("dialog", { name: "Closing early today" });
  await expect(first).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.activeElement?.closest("[role=dialog]") !== null &&
          document.activeElement?.closest("[role=dialog]") !== undefined,
      ),
    )
    .toBe(true);
  const before = await page.evaluate(() => window.scrollY);
  // Playwright has no wheel for a phone in Safari's engine.
  if (!(isMobile && browserName === "webkit")) await page.mouse.wheel(0, 600);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await checkPage(page, "guest-alert", false);
  await page.keyboard.press("Escape");
  await expect(first).toBeHidden();

  const second = page.getByRole("dialog", {
    name: "Momo Monday: two plates for $18",
  });
  await expect(second).toBeVisible();
  await expect(second.getByText("MOMO18")).toBeVisible();
  await expect(
    second.getByRole("link", { name: "Add to my order" }),
  ).toHaveAttribute("href", "/menu");
  await checkPage(page, "guest-offer", false);
  if (boardsDir()) await besideBoard(browser, page, "ThemeHimalPopup", "popup");
  await second.getByRole("button", { name: "No thanks" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The same visit, other pages and a reload: neither comes back.
  await expect(
    shownBar.getByRole("link", { name: "Order now" }),
  ).toHaveAttribute("href", "/menu");
  await page.goto("/menu");
  await expect(shownBar).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Closing the bar is remembered for the day.
  await shownBar.getByRole("button", { name: "Close announcement" }).click();
  await expect(shownBar).toHaveCount(0);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(shownBar).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("nothing opens over checkout", async ({ page, request }) => {
  await request.post(`${mock}/test/announcements`, { data: [offer, bar] });
  await page.goto("/checkout");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("complementary", { name: "Announcement" }),
  ).toHaveCount(0);
});

test("a new visit sees the offer again, and the once-only alert never", async ({
  browser,
  request,
}) => {
  await request.post(`${mock}/test/announcements`, { data: [offer, alert] });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("http://demo.localhost:3100/");
  await page
    .getByRole("dialog", { name: "Closing early today" })
    .getByRole("button", { name: "Got it" })
    .click();
  await page
    .getByRole("dialog", { name: /Momo Monday/ })
    .getByRole("button", { name: "No thanks" })
    .click();
  await page.close();
  // A new tab is a new visit: it keeps what the device keeps, not the visit.
  const later = await context.newPage();
  await later.goto("http://demo.localhost:3100/");
  await expect(
    later.getByRole("dialog", { name: /Momo Monday/ }),
  ).toBeVisible();
  await expect(later.getByRole("dialog")).toHaveCount(1);
  await later.getByRole("button", { name: "No thanks" }).click();
  await expect(later.getByRole("dialog")).toHaveCount(0);
  await context.close();
});

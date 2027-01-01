import { expect, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { dayAhead, dayButton, pickDay } from "./calendar";
import { checkPage, onPhone, watch } from "./check-page";

const mock = "http://localhost:4010";
// The restaurant in the mock that takes table bookings.
const lotus = "http://lotus.localhost:3100";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

test("a restaurant that takes no bookings has no booking page or link", async ({
  page,
}) => {
  await page.goto("/reserve");
  await expect(
    page
      .getByText(/could not be found|not found|can’t find that page/i)
      .first(),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Book a table" })).toHaveCount(
    0,
  );
  await page.goto("/");
  if (onPhone(page))
    await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("link", { name: "Reserve" })).toHaveCount(0);
});

test("a guest books a table, opens the link and cancels", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await page.goto(`${lotus}/`);
  if (onPhone(page))
    await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("link", { name: "Reserve", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Book a table" }),
  ).toBeVisible();
  const form = page.getByRole("form", { name: "Book a table" });
  // The buttons are labels around visually hidden radio buttons.
  const guests = (count: number) =>
    form
      .locator("label")
      .filter({ hasText: new RegExp(`^${count}\\s*guests?$`) })
      .click();
  // What the backend does not do is not promised.
  await expect(
    page.getByText(/occasion|text you|15 minutes|two hours/i),
  ).toHaveCount(0);

  // Six guests find no table; seven or more are asked to call.
  await guests(6);
  await expect(form.getByText(/No tables are open for 6 guests/)).toBeVisible();
  await form.getByText("7 or more").click();
  await expect(form.getByRole("status")).toContainText(
    "Tables for 7 or more are not booked online",
  );

  await guests(4);
  // Two days from now it is closed, and the day after is full for four.
  const closed = dayAhead(2);
  const full = dayAhead(3);
  const thisMonth = (day: string) =>
    day.slice(0, 7) === dayAhead(0).slice(0, 7);
  // The month is looked up at the pace the backend allows.
  const greyed = { timeout: 15_000 };
  if (thisMonth(closed))
    await expect(dayButton(form, closed)).toBeDisabled(greyed);
  if (thisMonth(full)) await expect(dayButton(form, full)).toBeDisabled(greyed);
  // The last day it takes, and nothing after it.
  await pickDay(form, dayAhead(30));
  await expect(form.getByText("7:00 pm")).toBeVisible();
  const after = dayButton(form, dayAhead(31));
  if (await after.count()) await expect(after).toBeDisabled();
  await expect(
    form.getByRole("button", { name: "Go to the Next Month" }),
  ).toHaveAttribute("aria-disabled", "true");
  while (
    (await form
      .getByRole("button", { name: "Go to the Previous Month" })
      .getAttribute("aria-disabled")) !== "true"
  )
    await form
      .getByRole("button", { name: "Go to the Previous Month" })
      .click();
  await pickDay(form, dayAhead(1));
  await form.getByText("7:00 pm").click();
  await expect(form.locator("[data-summary]")).toHaveText(
    "4 guests · Tomorrow · 7:00 pm",
  );
  await form.getByLabel("Full name").fill("Late Guest");
  await form.getByLabel("Phone number").fill("2175550123");
  await form.getByLabel("Email").fill("asha@example.test");
  await form.getByLabel(/Anything we should know/).fill("A high chair.");
  await checkPage(page, "guest-reserve");
  if (boardsDir())
    await besideBoard(browser, page, "ThemeTableReserve", "reserve");

  // The table went a moment ago: said so, and the other times are offered.
  await form.getByRole("button", { name: "Confirm reservation" }).click();
  await expect(form.getByRole("alert")).toContainText(
    "That time was taken a moment ago",
  );
  await expect(form.getByText("7:00 pm")).toHaveCount(0);
  await expect(
    form.getByRole("button", { name: "Confirm reservation" }),
  ).toBeDisabled();
  await form.getByText("6:30 pm").click();
  await form.getByLabel("Full name").fill("Asha Rai");
  // A double tap books once.
  await form.getByRole("button", { name: "Confirm reservation" }).dblclick();
  await expect(
    page.getByRole("heading", { name: "Your table is booked" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    /4 guests · .* at 6:30 pm/,
  );
  await expect(page.getByText(/confirmation is on its way to/)).toContainText(
    "asha@example.test",
  );
  const { bookings } = await (
    await page.request.get(`${mock}/test/orders-placed`)
  ).json();
  expect(bookings).toHaveLength(1);
  expect(bookings[0]).toMatchObject({
    name: "Asha Rai",
    partySize: 4,
    note: "A high chair.",
  });

  // The private page the emailed link opens.
  await page.getByRole("link", { name: "See or cancel this booking" }).click();
  await expect(page).toHaveURL(/\/reservations\?token=booking-link-1$/);
  const booking = page.getByRole("region", { name: "Your table is booked" });
  await expect(booking).toContainText("4 guests");
  await expect(booking).toContainText("at 6:30 pm");
  await checkPage(page, "guest-booking");
  // Not on a board: kept as a picture for review.
  if (boardsDir())
    await page.screenshot({
      path: `test-results/boards/booking-${onPhone(page) ? "phone" : "desktop"}.png`,
      fullPage: true,
    });
  await booking.getByRole("button", { name: "Cancel booking" }).click();
  await booking.getByRole("button", { name: "Keep my booking" }).click();
  await booking.getByRole("button", { name: "Cancel booking" }).click();
  await booking.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(
    page.getByRole("heading", { name: "This booking is cancelled" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "This booking is cancelled" }),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test("a link that opens no booking says so", async ({ page }) => {
  await page.goto(`${lotus}/reservations?token=nothing-here`);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "This booking link does not open a booking.",
  );
});

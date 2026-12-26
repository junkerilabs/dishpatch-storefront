import { expect, test } from "@playwright/test";
import { besideBoard, boardsDir } from "./boards";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

test("a guest sends a message to one of the locations", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  await page.goto("/contact");
  await expect(
    page.getByRole("heading", { level: 1, name: "Get in touch" }),
  ).toBeVisible();

  // Each location, with a phone link and directions that work from a phone.
  const riverside = page.getByRole("region", { name: "Riverside" });
  await expect(
    riverside.getByRole("link", { name: "Call (217) 555-0142" }),
  ).toHaveAttribute("href", "tel:+12175550142");
  await expect(
    riverside.getByRole("link", { name: /Get directions/ }),
  ).toHaveAttribute("href", /google\.com\/maps.*40%20River%20Road/);
  await expect(page.getByRole("region", { name: "Downtown" })).toContainText(
    "Open now",
  );
  await expect(page.getByText(/catering|press or partnerships/i)).toHaveCount(
    0,
  );

  const form = page.getByRole("form", { name: "Send a message" });
  await form.getByLabel("Full name").fill("Too Many");
  await form.getByLabel("Email").fill("asha@example.test");
  await form.getByLabel("What is it about?").selectOption("Feedback");
  await form.getByLabel("Which location?").selectOption("Riverside");
  await form.getByLabel("Your message").fill("The momo were great.");
  await checkPage(page, "guest-contact");
  if (boardsDir())
    await besideBoard(browser, page, "ThemeHimalContact", "contact");

  // Too many from one address: explained, and every word stays.
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "Too many messages were sent from here. You can send it again in 5 minutes.",
  );
  await expect(form.getByLabel("Your message")).toHaveValue(
    "The momo were great.",
  );

  await form.getByLabel("Full name").fill("Asha Rai");
  // A number typed the usual way goes out in its full form (DS-89).
  await form.getByLabel(/^Phone number/).fill("(217) 555-0142");
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(
    page.getByRole("heading", { name: "Namche Kitchen has your message" }),
  ).toBeVisible();
  const { messages } = await (
    await page.request.get(`${mock}/test/orders-placed`)
  ).json();
  expect(messages).toEqual([
    {
      locationId: "00000000-0000-4000-8000-000000000010",
      name: "Asha Rai",
      email: "asha@example.test",
      phone: "+12175550142",
      subject: "FEEDBACK",
      message: "The momo were great.",
    },
  ]);
  // Nothing typed is kept.
  await page.getByRole("button", { name: "Send another message" }).click();
  await expect(form.getByLabel("Your message")).toHaveValue("");
  expect(problems).toEqual([]);
});

test("the site's navigation leads to the contact page", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  if (isMobile)
    await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("link", { name: "Contact", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/contact$/);
});

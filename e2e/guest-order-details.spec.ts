import { expect, type Page, test } from "@playwright/test";
import { besideBoard, hasBoard } from "./boards";
import { checkPage, watch } from "./check-page";

const mock = "http://localhost:4010";
test.beforeEach(async ({ request }) => {
  await request.post(`${mock}/test/reset`);
});

const details = (page: Page) =>
  page.getByRole("dialog", { name: "Order details" });

test("a guest asks for delivery to the demo location before filling the cart", async ({
  page,
  browser,
}) => {
  const problems = watch(page);
  // Where the home page's "Order delivery" button leads.
  await page.goto("/menu?order=delivery");
  const popup = details(page);
  await expect(popup).toBeVisible();
  // The address no longer asks for the pop-up, so Back does not reopen it.
  await expect(page).toHaveURL(/\/menu$/);
  await expect(popup.getByText("Delivery", { exact: true })).toBeChecked();
  // Without a map key in the restaurant's settings: plain fields.
  await expect(
    popup.getByRole("combobox", { name: "Street address" }),
  ).toHaveCount(0);

  await popup.getByLabel("Street address").fill("18 Linden Court");
  await popup.getByLabel("City").fill("Springfield");
  await popup.getByLabel("State or region").fill("IL");
  await popup.getByLabel("ZIP or postal code").fill("99999");
  await popup.getByRole("button", { name: "Check this address" }).click();
  await expect(
    popup.getByText("That address is outside the area we deliver to."),
  ).toBeVisible();
  await expect(
    popup.getByRole("button", { name: "switch to pickup" }),
  ).toBeVisible();
  await popup.getByRole("button", { name: /Start order/ }).click();
  await expect(popup.getByRole("alert")).toHaveText(
    "Check your delivery address first, or switch to pickup.",
  );

  await popup.getByLabel("ZIP or postal code").fill("62704");
  await popup.getByRole("button", { name: "Check this address" }).click();
  await expect(
    popup.getByText("Delivery fee $3.99. Smallest order $10.00."),
  ).toBeVisible();
  await expect(popup.getByRole("radio", { name: /ASAP/ })).toBeChecked();
  await checkPage(page, "order-details-delivery", false);
  if (hasBoard("ThemeHimalStart"))
    await besideBoard(browser, page, "ThemeHimalStart", "order-details");

  await popup.getByRole("button", { name: /Start order/ }).click();
  await expect(popup).toBeHidden();
  await expect(page.getByText("Delivering to 18 Linden Court.")).toBeVisible();
  await expect(
    page.getByText(/Delivery fee \$3\.99\. Smallest order \$10\.00\./),
  ).toBeVisible();

  // Checkout starts with the same address, checked again, and its price.
  await page.getByRole("link", { name: "Add Chicken momo" }).click();
  const sheet = page.getByRole("dialog", { name: "Chicken momo" });
  await sheet.getByRole("button", { name: /Add to order/ }).click();
  await expect(sheet).toBeHidden();
  await page.goto("/cart");
  // The cart's own page says where the order is going, and what that costs.
  await expect(
    page
      .getByRole("region", { name: "Delivery details" })
      .getByText(/Delivering to 18 Linden Court\. Delivery fee \$3\.99\./),
  ).toBeVisible();
  await page.getByRole("link", { name: "Go to checkout" }).click();
  await expect(
    page.getByRole("heading", { name: "Delivery details" }),
  ).toBeVisible();
  await expect(page.getByLabel("Street address")).toHaveValue(
    "18 Linden Court",
  );
  await expect(page.getByLabel("ZIP or postal code")).toHaveValue("62704");
  // The cart the guest came from is kept, out of sight, and says it too.
  await expect(
    page
      .getByText("Delivery fee $3.99. Smallest order $10.00.")
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByTestId("total").filter({ visible: true })).toHaveText(
    "$17.49",
  );
  expect(problems).toEqual([]);
});

test("the pickup button opens the pop-up on pickup, and a guest can just look", async ({
  page,
}) => {
  await page.goto("/menu?order=pickup");
  const popup = details(page);
  await expect(popup.getByText("Pickup", { exact: true })).toBeChecked();
  await expect(popup.getByLabel("Street address")).toHaveCount(0);
  await expect(popup.getByRole("radio", { name: /ASAP/ })).toBeChecked();
  await checkPage(page, "order-details-pickup", false);
  // A later time is picked on the calendar.
  await popup.getByText("Schedule pickup", { exact: true }).click();
  await expect(
    popup.getByRole("group", { name: "Time", exact: true }),
  ).toBeVisible();
  await checkPage(page, "order-details-schedule", false);
  await popup.getByText("Pickup ASAP", { exact: true }).click();
  await expect(popup.getByRole("grid")).toHaveCount(0);
  await popup
    .getByRole("button", { name: "Just looking? See the menu first" })
    .click();
  await expect(popup).toBeHidden();
  await expect(
    page.getByRole("link", { name: "Add Chicken momo" }),
  ).toBeVisible();
});

test("with a map key, Google suggests addresses and the picked one is checked", async ({
  page,
}) => {
  const problems = watch(page);
  // Google's script, standing in: the two calls the page makes, and nothing else.
  let asked = "";
  await page.route("https://maps.googleapis.com/**", (route) => {
    asked = route.request().url();
    return route.fulfill({
      contentType: "text/javascript",
      body: `window.google = { maps: { importLibrary: async () => ({
        AutocompleteSessionToken: class {},
        AutocompleteSuggestion: { fetchAutocompleteSuggestions: async ({ input }) => ({
          suggestions: [{ placePrediction: {
            text: { text: input + "nden Court, Springfield, IL, USA" },
            toPlace: () => ({
              addressComponents: [
                { longText: "18", shortText: "18", types: ["street_number"] },
                { longText: "Linden Court", shortText: "Linden Ct", types: ["route"] },
                { longText: "Springfield", shortText: "Springfield", types: ["locality"] },
                { longText: "Illinois", shortText: "IL", types: ["administrative_area_level_1"] },
                { longText: "62704", shortText: "62704", types: ["postal_code"] },
              ],
              fetchFields: async () => ({}),
            }),
          } }],
        }) },
      }) } };`,
    });
  });
  await page.goto("http://maps.localhost:3100/menu?order=delivery");
  const popup = details(page);
  const street = popup.getByRole("combobox", { name: "Street address" });
  await street.pressSequentially("18 Li");
  const option = popup.getByRole("option", {
    name: "18 Linden Court, Springfield, IL, USA",
  });
  await expect(option).toBeVisible();
  // The restaurant's own key, and the page's rules let the script in.
  expect(asked).toContain("key=test-maps-key");
  await checkPage(page, "order-details-suggestions", false);
  await street.press("ArrowDown");
  await street.press("Enter");
  await expect(street).toHaveValue("18 Linden Court");
  await expect(popup.getByLabel("City")).toHaveValue("Springfield");
  await expect(popup.getByLabel("State or region")).toHaveValue("IL");
  await expect(popup.getByLabel("ZIP or postal code")).toHaveValue("62704");
  await expect(
    popup.getByText("Delivery fee $3.99. Smallest order $10.00."),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

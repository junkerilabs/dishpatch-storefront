import { expect, type Page, test } from "@playwright/test";
import { signOut } from "./admin";
import { checkPage, onPhone, watch } from "./check-page";

const signIn = async (page: Page, role: string, path = "/admin") => {
  await page.goto(path);
  await page.getByLabel("Email").fill(`${role}@demo.example`);
  await page.getByLabel("Password").fill("right");
  await page.getByRole("button", { name: "Sign in" }).click();
};

/** The sections a person can reach: the sidebar, or the phone's menu. */
async function sections(page: Page) {
  const phone = onPhone(page);
  if (phone)
    await page.getByRole("button", { name: "Open navigation" }).click();
  const nav = phone
    ? page.getByRole("dialog").getByRole("navigation", { name: "Sections" })
    : page
        .getByRole("complementary", { name: "Admin" })
        .getByRole("navigation", { name: "Sections" });
  await expect(nav.getByRole("link").first()).toBeVisible();
  const names = await nav.getByRole("link").allTextContents();
  if (phone) await page.keyboard.press("Escape");
  return names;
}

const menus = {
  staff: ["Orders", "Your sign-in"],
  manager: [
    "Dashboard",
    "Orders",
    "Menu",
    "Customers",
    "Rewards and promos",
    "Gift cards",
    "Reviews",
    "Reports",
    "Time sheets",
    "Payments",
    "Website",
    "Settings",
  ],
  owner: [
    "Dashboard",
    "Orders",
    "Menu",
    "Customers",
    "Rewards and promos",
    "Automatic emails",
    "Gift cards",
    "Reviews",
    "Reports",
    "Time sheets",
    "Payments",
    "Website",
    "Settings",
    "Activity log",
  ],
};

for (const [role, menu] of Object.entries(menus))
  test(`the ${role} sees their own menu`, async ({ page }) => {
    const problems = watch(page);
    await signIn(page, role);
    // Staff have no dashboard: they land on orders.
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: role === "staff" ? "Orders" : "Dashboard",
      }),
    ).toBeVisible();
    if (role === "staff") await expect(page).toHaveURL(/\/admin\/orders$/);
    expect(await sections(page)).toEqual(menu);
    // Nothing is wider than the screen, so a phone does not zoom out.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    if (onPhone(page))
      expect(await page.evaluate(() => window.innerWidth)).toBe(
        page.viewportSize()?.width,
      );
    await checkPage(page, `admin-shell-${role}`);
    expect(problems).toEqual([]);
  });

test("a screen that is not the role's is refused by its address too", async ({
  page,
}) => {
  await signIn(page, "manager", "/admin/activity");
  await expect(
    page.getByText("This screen is not for your role"),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Activity log" })).toHaveCount(
    0,
  );
});

test("the owner's dashboard shows in the shell, with the way to the site", async ({
  page,
}) => {
  await signIn(page, "owner");
  await expect(
    page.getByRole("heading", { name: "Sales by hour" }),
  ).toBeVisible();
  const site = page.getByRole("link", { name: /View my site/ });
  await expect(site).toHaveAttribute("href", "/");
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  if (onPhone(page)) {
    // The phone's bar holds the four main sections.
    const bar = page.getByRole("navigation", { name: "Main sections" });
    await expect(bar.getByRole("link")).toHaveText([
      "Home",
      "Orders",
      "Menu",
      "Reviews",
    ]);
    await expect(bar.getByRole("link", { name: "Home" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await bar.getByRole("link", { name: "Orders" }).click();
    await expect(page).toHaveURL(/\/admin\/orders$/);
  } else {
    await expect(
      page
        .getByRole("complementary", { name: "Admin" })
        .getByText("Owner", { exact: true }),
    ).toBeVisible();
  }
});

test("the chosen location stays in the address", async ({ page }) => {
  test.skip(
    onPhone(page),
    "the switcher is the same control inside the phone's menu",
  );
  await signIn(page, "owner");
  const side = page.getByRole("complementary", { name: "Admin" });
  await expect(side.getByTestId("open-line")).toHaveText(
    "1 of 2 locations open",
  );
  await side.getByRole("button", { name: /Switch location/ }).click();
  await expect(page.getByRole("menuitemradio")).toHaveText([
    "All locations",
    "Downtown",
    "Riverside",
  ]);
  // The menu library keeps hidden focus guards beside an open menu, and
  // draws the menu outside the page's landmarks. Both are its own doing.
  await checkPage(page, "admin-location-menu", false, [
    "aria-hidden-focus",
    "region",
  ]);
  await page.getByRole("menuitemradio", { name: "Riverside" }).click();
  await expect(page).toHaveURL(/\/admin\?location=[0-9a-f-]+$/);
  await expect(side.getByTestId("open-line")).toHaveText(
    "Closed · opens Sat 11:00 AM",
  );
  // The link to another section carries it on, and a reload keeps it.
  await side.getByRole("link", { name: "Orders" }).click();
  await expect(page).toHaveURL(/\/admin\/orders\?location=[0-9a-f-]+$/);
  await page.reload();
  await expect(
    side.getByRole("button", { name: /Riverside.*Switch location/ }),
  ).toBeVisible();
  // The menu belongs to one location: "All locations" is not offered there.
  await side.getByRole("link", { name: "Menu", exact: true }).click();
  await side.getByRole("button", { name: /Switch location/ }).click();
  await expect(page.getByRole("menuitemradio")).toHaveText([
    "Downtown",
    "Riverside",
  ]);
});

test("staff can pick only the location they work at", async ({ page }) => {
  test.skip(onPhone(page), "the same control inside the phone's menu");
  await signIn(page, "staff");
  const side = page.getByRole("complementary", { name: "Admin" });
  await expect(side.getByTestId("open-line")).toHaveText(
    "Open now · closes 10:00 PM",
  );
  await expect(side.getByText("Riverside")).toHaveCount(0);
  await expect(
    side.getByRole("button", { name: /Switch location/ }),
  ).toHaveCount(0);
  // Another location's address shows theirs all the same.
  await page.goto(
    "/admin/orders?location=00000000-0000-7000-8000-00000000000a",
  );
  await expect(side.getByText("Downtown").first()).toBeVisible();
  await expect(side.getByText("Riverside")).toHaveCount(0);
});

test("signing out from the shell returns to sign-in", async ({ page }) => {
  await signIn(page, "owner");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await signOut(page);
  await expect(
    page.getByRole("heading", { name: "Sign in", exact: true }),
  ).toBeVisible();
});

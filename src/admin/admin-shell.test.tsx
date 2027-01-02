import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { AdminShell } from "./admin-shell";
import {
  adminHref,
  chooseLocation,
  openLine,
  openLineForAll,
} from "./locations";
import {
  homeFor,
  locationsFor,
  roleOf,
  sectionAt,
  sectionsFor,
} from "./permissions";

const address = { pathname: "/admin/orders", search: "" };
const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => address.pathname,
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace }),
}));

const maple = {
  id: "loc-maple",
  name: "Maple Avenue",
  timeZone: "America/Chicago",
  openNow: true,
  nextClosing: "2026-12-26T04:00:00.000Z",
};
const east = {
  id: "loc-east",
  name: "Eastgate",
  timeZone: "America/Chicago",
  openNow: false,
  nextOpening: "2026-12-26T17:00:00.000Z",
};
const person = (role: string, managed: string[] = []): ProfileResponse =>
  ({
    id: role,
    name: `Pat ${role.toLowerCase()}`,
    email: `${role.toLowerCase()}@example.test`,
    roles: [role],
    managedLocationIds: managed,
  }) as ProfileResponse;

beforeEach(() => {
  address.pathname = "/admin/orders";
  address.search = "";
  push.mockClear();
  replace.mockClear();
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({ content: [maple, east] }),
    ),
  );
});

function show(profile: ProfileResponse) {
  return render(
    <Providers>
      <AdminShell restaurant="Example Kitchen" profile={profile}>
        <p>The screen</p>
      </AdminShell>
    </Providers>,
  );
}
const sidebar = () => screen.getByRole("complementary", { name: "Admin" });
const sectionNames = () =>
  within(within(sidebar()).getByRole("navigation", { name: "Sections" }))
    .getAllByRole("link")
    .map((link) => link.textContent);

describe("what each role sees", () => {
  it("staff see orders and their own sign-in, and nothing else", () => {
    show(person("STAFF", ["loc-maple"]));
    expect(sectionNames()).toEqual(["Orders", "Your sign-in"]);
  });

  it("a manager also sees the menu, guests, numbers and settings", () => {
    show(person("MANAGER", ["loc-maple"]));
    expect(sectionNames()).toEqual([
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
    ]);
  });

  it("an owner sees everything, with payments, the website and the activity log", () => {
    show(person("OWNER"));
    expect(sectionNames()).toEqual([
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
    ]);
  });

  it("marks the section in view", () => {
    show(person("OWNER"));
    expect(
      within(sidebar()).getByRole("link", { name: "Orders" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(sidebar()).getByRole("link", { name: "Menu" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("refuses a screen the role does not have, even by its address", () => {
    address.pathname = "/admin/activity";
    show(person("MANAGER", ["loc-maple"]));
    expect(screen.queryByText("The screen")).toBeNull();
    expect(
      screen.getByText("Your role does not allow this.", { exact: false }),
    ).toBeVisible();
  });

  it("takes staff from the dashboard's address to their own first screen", async () => {
    address.pathname = "/admin";
    show(person("STAFF", ["loc-maple"]));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/admin/orders"));
    expect(screen.queryByText("The screen")).toBeNull();
  });

  it("shows who is signed in, with their role, and the way to the site", () => {
    show(person("MANAGER", ["loc-maple"]));
    expect(within(sidebar()).getByText("Pat manager")).toBeVisible();
    expect(within(sidebar()).getByText("Manager")).toBeVisible();
    expect(
      within(sidebar()).getByRole("button", { name: "Sign out" }),
    ).toBeVisible();
    const site = screen.getByRole("link", { name: /View my site/ });
    expect(site).toHaveAttribute("href", "/");
    expect(site).toHaveAttribute("target", "_blank");
  });

  it("has no search box, because nothing can search across the admin", () => {
    show(person("OWNER"));
    expect(screen.queryByRole("searchbox")).toBeNull();
  });
});

describe("locations", () => {
  const switcher = () =>
    within(sidebar()).findByRole("button", { name: /Switch location/ });

  it("an owner picks any location, or all of them", async () => {
    const user = userEvent.setup();
    show(person("OWNER"));
    await user.click(await switcher());
    expect(
      (await screen.findAllByRole("menuitemradio")).map(
        (item) => item.textContent,
      ),
    ).toEqual(["All locations", "Eastgate", "Maple Avenue"]);
    await user.click(screen.getByRole("menuitemradio", { name: "Eastgate" }));
    expect(push).toHaveBeenCalledWith("/admin/orders?location=loc-east");
  });

  it("staff with one location get no switcher, only its name", async () => {
    show(person("STAFF", ["loc-maple"]));
    expect(
      await within(sidebar()).findAllByText("Maple Avenue"),
    ).not.toHaveLength(0);
    expect(
      within(sidebar()).queryByRole("button", { name: /Switch location/ }),
    ).toBeNull();
    expect(within(sidebar()).queryByText("Eastgate")).toBeNull();
  });

  it("a manager of two locations cannot be shown a third by its address", async () => {
    server.use(
      http.get("*/api/v1/locations", () =>
        HttpResponse.json({
          content: [maple, east, { id: "loc-other", name: "Riverside" }],
        }),
      ),
    );
    address.search = "location=loc-other";
    const user = userEvent.setup();
    show(person("MANAGER", ["loc-maple", "loc-east"]));
    await user.click(await switcher());
    expect(
      (await screen.findAllByRole("menuitemradio")).map(
        (item) => item.textContent,
      ),
    ).toEqual(["All locations", "Eastgate", "Maple Avenue"]);
  });

  it("keeps the chosen location in every link", async () => {
    address.search = "location=loc-east";
    show(person("OWNER"));
    await within(sidebar()).findAllByText("Eastgate");
    expect(
      within(sidebar()).getByRole("link", { name: "Menu" }),
    ).toHaveAttribute("href", "/admin/menu?location=loc-east");
    expect(
      within(sidebar()).getByRole("link", { name: "Dashboard" }),
    ).toHaveAttribute("href", "/admin?location=loc-east");
  });

  it("offers all locations only where the screen can show them", async () => {
    address.pathname = "/admin/menu";
    const user = userEvent.setup();
    show(person("OWNER"));
    await user.click(await switcher());
    expect(
      (await screen.findAllByRole("menuitemradio")).map(
        (item) => item.textContent,
      ),
    ).toEqual(["Eastgate", "Maple Avenue"]);
  });

  it("says whether the location is open, in its own time", async () => {
    address.search = "location=loc-maple";
    show(person("OWNER"));
    await waitFor(() =>
      expect(within(sidebar()).getByTestId("open-line")).toHaveTextContent(
        "Open now · closes 10:00 PM",
      ),
    );
  });

  it("counts the open ones when all are in view", async () => {
    show(person("OWNER"));
    await waitFor(() =>
      expect(within(sidebar()).getByTestId("open-line")).toHaveTextContent(
        "1 of 2 locations open",
      ),
    );
  });

  it("says so when the locations cannot be loaded, and still shows the screen", async () => {
    server.use(
      http.get("*/api/v1/locations", () =>
        HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }),
      ),
    );
    show(person("STAFF", ["loc-maple"]));
    expect(
      await screen.findByText("The locations could not be loaded"),
    ).toBeVisible();
    expect(screen.getByText("Your role does not allow this.")).toBeVisible();
    expect(screen.getByText("The screen")).toBeVisible();
  });
});

describe("the rules", () => {
  it("take the highest role and ignore a guest's", () => {
    expect(roleOf(person("OWNER"))).toBe("OWNER");
    expect(
      roleOf({ roles: ["STAFF", "MANAGER"] } as unknown as ProfileResponse),
    ).toBe("MANAGER");
    expect(roleOf(person("CUSTOMER"))).toBeUndefined();
    expect(sectionsFor(person("CUSTOMER"))).toEqual([]);
    // A role this build does not know opens nothing.
    expect(sectionsFor(person("AUDITOR"))).toEqual([]);
  });

  it("land each role on its first screen", () => {
    expect(homeFor(person("STAFF"))).toBe("/admin/orders");
    expect(homeFor(person("MANAGER"))).toBe("/admin");
  });

  it("find the section of an address", () => {
    expect(sectionAt("/admin")?.id).toBe("dashboard");
    expect(sectionAt("/admin/orders/123")?.id).toBe("orders");
    expect(sectionAt("/admin/nothing")).toBeUndefined();
  });

  it("give staff and managers only their own locations", () => {
    const all = [maple, east];
    expect(locationsFor(person("OWNER"), all)).toEqual(all);
    expect(locationsFor(person("MANAGER", ["loc-east"]), all)).toEqual([east]);
    expect(locationsFor(person("STAFF"), all)).toEqual([]);
  });

  it("choose the location an address names", () => {
    const all = [east, maple];
    expect(chooseLocation(all, null, true)).toEqual({
      location: undefined,
      all: true,
    });
    expect(chooseLocation(all, "loc-maple", true).location).toBe(maple);
    expect(chooseLocation(all, null, false).location).toBe(east);
    expect(chooseLocation(all, "loc-nope", false).location).toBe(east);
    expect(chooseLocation([maple], null, true)).toEqual({
      location: maple,
      all: false,
    });
    expect(adminHref("/menu", undefined)).toBe("/admin/menu");
  });

  it("word the opening line", () => {
    expect(openLine(east)).toBe("Closed · opens Sat 11:00 AM");
    // Open with no closing time: the location does not close.
    expect(openLine({ ...east, paused: true })).toBe(
      "Online orders paused · back Sat 11:00 AM",
    );
    expect(openLine({ openNow: true })).toBe("Open 24 hours");
    expect(openLine({ ...maple, openNow: true, nextClosing: undefined })).toBe(
      "Open 24 hours",
    );
    expect(
      openLine({
        openNow: true,
        nextClosing: "2026-07-02T03:00:00Z",
        timeZone: "America/Chicago",
      }),
    ).toBe("Open now · closes 10:00 PM");
    expect(openLineForAll([maple, { ...east, openNow: true }])).toBe(
      "Both locations open",
    );
    expect(openLineForAll([east])).toBe("All locations closed");
    expect(openLineForAll([])).toBe("No locations");
  });
});

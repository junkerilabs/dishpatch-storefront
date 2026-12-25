import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, test, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Announcements } from "./announcements";

let path = "/";
vi.mock("next/navigation", () => ({ usePathname: () => path }));

const offer = {
  id: "offer",
  type: "OFFER",
  placement: "EVERY_PAGE",
  frequency: "ONCE_PER_VISIT",
  priority: 5,
  title: "Momo Monday: two plates for $18",
  body: "Any two momo plates.",
  promoCode: "MOMO18",
  button: { label: "Add to my order", path: "/menu" },
};
const alert = {
  id: "alert",
  type: "ALERT",
  placement: "EVERY_PAGE",
  frequency: "ALWAYS",
  priority: 9,
  title: "Closing early today",
  body: "We close at 8 pm tonight.",
};
const bar = {
  id: "bar",
  type: "BAR",
  placement: "EVERY_PAGE",
  frequency: "ONCE_PER_DAY",
  title: "Free delivery this weekend.",
  button: { label: "Order now", path: "https://evil.example/" },
};
const serve = (list: object[]) =>
  server.use(
    http.get("*/api/v1/locations/loc/announcements", () =>
      HttpResponse.json(list),
    ),
  );
const show = () => render(<Announcements locationId="loc" />);

beforeEach(() => {
  path = "/";
  localStorage.clear();
  sessionStorage.clear();
});

test("one pop-up shows at a time, the highest priority first", async () => {
  serve([offer, alert]);
  show();
  const first = await screen.findByRole("dialog", {
    name: "Closing early today",
  });
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  await userEvent.click(within(first).getByRole("button", { name: "Got it" }));
  const second = await screen.findByRole("dialog", {
    name: "Momo Monday: two plates for $18",
  });
  await userEvent.click(
    within(second).getByRole("button", { name: "No thanks" }),
  );
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("an offer's code can be copied, and its button opens a page of this site", async () => {
  const user = userEvent.setup();
  serve([offer]);
  show();
  const dialog = await screen.findByRole("dialog");
  expect(
    within(dialog).getByRole("link", { name: "Add to my order" }),
  ).toHaveAttribute("href", "/menu");
  await user.click(within(dialog).getByRole("button", { name: "Copy code" }));
  expect(await within(dialog).findByText("Copied.")).toBeVisible();
  expect(await navigator.clipboard.readText()).toBe("MOMO18");
});

test("Escape closes a pop-up, and a closed offer stays away for the visit", async () => {
  serve([offer]);
  const first = show();
  await screen.findByRole("dialog");
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  // The next page of the same visit.
  first.unmount();
  path = "/menu";
  show();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("the bar shows above the page, closes, and its link never leaves the site", async () => {
  serve([bar]);
  show();
  const shown = await screen.findByRole("complementary", {
    name: "Announcement",
  });
  expect(shown).toHaveTextContent("Free delivery this weekend.");
  // A button to another site is not offered.
  expect(within(shown).queryByRole("link")).toBeNull();
  await userEvent.click(
    within(shown).getByRole("button", { name: "Close announcement" }),
  );
  expect(screen.queryByRole("complementary")).toBeNull();
});

test("nothing opens over checkout, and the backend is not asked", async () => {
  let asked = false;
  server.use(
    http.get("*/api/v1/locations/loc/announcements", () => {
      asked = true;
      return HttpResponse.json([offer, bar]);
    }),
  );
  path = "/checkout";
  show();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("complementary")).toBeNull();
  expect(asked).toBe(false);
});

test("an announcement for the menu page stays off the home page", async () => {
  serve([{ ...offer, placement: "MENU_PAGE" }]);
  const home = show();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByRole("dialog")).toBeNull();
  home.unmount();
  path = "/menu";
  show();
  expect(await screen.findByRole("dialog")).toBeVisible();
});

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import type { GiftCardResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { GiftCardPage } from "./gift-card-page";
import { GiftCardsScreen } from "./gift-cards-screen";

const address = { search: "" };
const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/gift-cards",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace }),
}));
let roles = ["OWNER"];
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => ({
    status: "signedIn",
    profile: { id: "p", roles, managedLocationIds: ["loc"] },
  }),
}));

const ANNA = "00000000-0000-4000-8000-000000000001";
const NEW = "00000000-0000-4000-8000-000000000002";
let sells: boolean;
let card: GiftCardResponse;
let asked: URLSearchParams[];
let calls: unknown[];

beforeEach(() => {
  roles = ["OWNER"];
  address.search = "";
  push.mockClear();
  replace.mockClear();
  sells = false;
  asked = [];
  calls = [];
  card = {
    id: ANNA,
    lastFour: "D6ZL",
    balance: "4.00",
    currency: "USD",
    blocked: false,
    recipient: "Anna",
    locationId: "loc",
    soldAt: "2026-12-30T18:00:00Z",
  };
  const settings = () =>
    HttpResponse.json({ soldAtTills: sells, takenAtTills: true });
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [{ id: "loc", name: "Downtown", timeZone: "America/Chicago" }],
      }),
    ),
    http.get("*/api/v1/gift-cards/settings", settings),
    http.put("*/api/v1/gift-cards/settings", async ({ request }) => {
      sells = ((await request.json()) as { soldAtTills: boolean }).soldAtTills;
      calls.push({ sells });
      return settings();
    }),
    http.get("*/api/v1/locations/loc/gift-cards/report", ({ request }) => {
      asked.push(new URL(request.url).searchParams);
      return HttpResponse.json({
        currency: "USD",
        sold: { amount: "75.00", count: 2 },
        added: { amount: "10.00", count: 1 },
        spent: { amount: "46.00", count: 3 },
        putBack: { amount: "21.00", count: 1 },
        paidOut: { amount: "5.00", count: 1 },
        open: { amount: "1250.00", count: 31 },
      });
    }),
    http.get("*/api/v1/gift-cards/:id", ({ params }) =>
      params.id === ANNA
        ? HttpResponse.json({
            card,
            entries: [
              {
                kind: "SPENT",
                amount: "-21.00",
                balance: "4.00",
                orderId: "o1",
                locationId: "loc",
                at: "2026-12-31T18:00:00Z",
              },
              {
                kind: "SOLD",
                way: "CASH",
                amount: "25.00",
                balance: "25.00",
                locationId: "loc",
                at: "2026-12-30T18:00:00Z",
              },
            ],
          })
        : HttpResponse.json(
            { code: "GIFT_CARD_NOT_FOUND", status: 404 },
            { status: 404 },
          ),
    ),
    http.put("*/api/v1/gift-cards/:id/blocked", async ({ request }) => {
      const { blocked } = (await request.json()) as { blocked: boolean };
      calls.push({ blocked });
      card = { ...card, blocked };
      return HttpResponse.json(card);
    }),
    http.post("*/api/v1/gift-cards/:id/replacement", () => {
      calls.push("replaced");
      const made = { ...card, id: NEW, lastFour: "PQRS" };
      card = { ...card, balance: "0.00", blocked: true, replacedBy: NEW };
      return HttpResponse.json({ code: "ABCD-EFGH-JKMN-PQRS", card: made });
    }),
    http.get("*/api/v1/gift-cards", ({ request }) => {
      asked.push(new URL(request.url).searchParams);
      return HttpResponse.json({
        content: [
          card,
          {
            ...card,
            id: NEW,
            lastFour: "9KTM",
            balance: "0.00",
            recipient: undefined,
          },
        ],
        page: { number: 0, size: 25, totalElements: 2, totalPages: 1 },
      });
    }),
  );
});

const show = () =>
  render(
    <Providers>
      <GiftCardsScreen />
    </Providers>,
  );
const open = (id = ANNA) =>
  render(
    <Providers>
      <GiftCardPage cardId={id} />
    </Providers>,
  );

it("starts selling them, and says what they brought in and paid for", async () => {
  const user = userEvent.setup();
  show();
  const sell = await screen.findByRole("switch", {
    name: "Sell gift cards at the till",
  });
  await waitFor(() => expect(sell).toBeEnabled());
  expect(screen.getByText(/Guests can still spend/)).toBeVisible();
  await user.click(sell);
  await waitFor(() => expect(sell).toBeChecked());
  expect(calls).toEqual([{ sells: true }]);

  const numbers = await screen.findByRole("heading", { name: "Downtown" });
  expect(numbers).toBeVisible();
  for (const text of ["$75.00", "2 cards", "$46.00", "3 payments", "$1,250.00"])
    expect(screen.getByText(text)).toBeVisible();
  expect(screen.getByText(/\$21\.00 put back/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Today" }));
  await waitFor(() => {
    const report = asked.filter((one) => one.has("from")).at(-1);
    expect(report?.get("from")).toBe(report?.get("to"));
  });
});

it("leaves selling them to an owner", async () => {
  roles = ["MANAGER"];
  show();
  expect(
    await screen.findByText("Only an owner can change this."),
  ).toBeVisible();
  await screen.findByRole("heading", { name: "Downtown" });
  expect(
    screen.getByRole("switch", { name: "Sell gift cards at the till" }),
  ).toBeDisabled();
});

it("lists the cards, and finds one by its last four or a name", async () => {
  const user = userEvent.setup();
  address.search = "q=anna&view=blocked";
  show();
  const table = await screen.findByRole("table", { name: "Gift cards" });
  const anna = (await within(table).findByText("Anna")).closest("tr");
  expect(anna).toHaveTextContent("$4.00");
  expect(anna).toHaveTextContent("Open");
  expect(within(table).getByText("Used up")).toBeVisible();
  expect(
    within(table).getByRole("link", { name: /ending in D6ZL/ }),
  ).toHaveAttribute("href", `/admin/gift-cards/${ANNA}?location=loc`);
  const list = asked.find((one) => one.has("search"));
  expect(list?.get("search")).toBe("anna");
  expect(list?.get("blocked")).toBe("true");
  await user.click(screen.getByRole("button", { name: "All" }));
  expect(push).toHaveBeenCalledWith(expect.not.stringContaining("view="));
});

it("says all that happened to a card, and blocks and unblocks it", async () => {
  const user = userEvent.setup();
  open();
  expect(
    await screen.findByRole("heading", { name: "Gift card ending in D6ZL" }),
  ).toBeVisible();
  const history = screen.getByRole("table", { name: /What happened/ });
  expect(within(history).getByText("Sold, in cash")).toBeVisible();
  expect(within(history).getByText("Paid an order")).toBeVisible();
  expect(
    within(history).getByRole("link", { name: "See the order" }),
  ).toHaveAttribute("href", "/admin/orders/o1?location=loc");

  await user.click(screen.getByRole("button", { name: "Block it" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("Its $4.00 stay on it");
  await user.click(within(dialog).getByRole("button", { name: "Block it" }));
  expect(await screen.findByText("Blocked")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Unblock it" }));
  await user.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Unblock it",
    }),
  );
  expect(await screen.findByText("Open")).toBeVisible();
  expect(calls).toEqual([{ blocked: true }, { blocked: false }]);
});

it("replaces a lost card and shows the new code once", async () => {
  const user = userEvent.setup();
  open();
  await user.click(
    await screen.findByRole("button", { name: "Replace a lost card" }),
  );
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("The old code stops working at once");
  await user.click(
    within(dialog).getByRole("button", { name: "Make the new card" }),
  );
  expect(await screen.findByText("ABCD-EFGH-JKMN-PQRS")).toBeVisible();
  expect(await screen.findByText("Replaced")).toBeVisible();
  expect(
    screen.getByRole("link", { name: "See the card that took its place" }),
  ).toHaveAttribute("href", `/admin/gift-cards/${NEW}?location=loc`);
  expect(
    screen.queryByRole("button", { name: "Replace a lost card" }),
  ).toBeNull();
  expect(calls).toEqual(["replaced"]);
});

it("says so when there is no such card", async () => {
  open("nonsense");
  expect(await screen.findByText("There is no such gift card")).toBeVisible();
});

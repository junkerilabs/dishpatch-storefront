import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, expect, it } from "vitest";
import type {
  CustomTenderRequest,
  CustomTendersRequest,
} from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { WaysToPay } from "./ways-to-pay";

let tenders: CustomTenderRequest[];
let services: CustomTendersRequest["services"];
let version: number;
let saves: CustomTenderRequest[][];

beforeEach(() => {
  tenders = [
    { id: "voucher", name: "House voucher", shown: true },
    { id: "campus", name: "Campus Eats", shown: false },
  ];
  services = [];
  version = 3;
  saves = [];
  const answer = () =>
    HttpResponse.json(
      { tenders, services },
      { headers: { ETag: `"${version}"` } },
    );
  server.use(
    http.get("*/api/v1/locations/loc/custom-tenders", answer),
    http.put("*/api/v1/locations/loc/custom-tenders", async ({ request }) => {
      if (request.headers.get("If-Match") !== `"${version}"`)
        return HttpResponse.json(
          { code: "PRECONDITION_FAILED", status: 412, title: "Changed" },
          {
            status: 412,
            headers: { "Content-Type": "application/problem+json" },
          },
        );
      const body = (await request.json()) as CustomTendersRequest;
      saves.push(body.tenders);
      version += 1;
      services = body.services ?? services;
      tenders = body.tenders.map((one) => ({ ...one, id: one.id ?? one.name }));
      return answer();
    }),
  );
});

const show = () =>
  render(
    <Providers>
      <WaysToPay locationId="loc" locationName="Downtown" />
    </Providers>,
  );
const list = () => screen.findByRole("list", { name: "Your own ways to pay" });

it("adds one, which shows on the till at once", async () => {
  const user = userEvent.setup();
  show();
  await list();
  await user.click(screen.getByRole("button", { name: "Add a way to pay" }));
  const dialog = await screen.findByRole("dialog");
  const name = within(dialog).getByLabelText("Name on the button");
  for (const [typed, why] of [
    [" ", "Give it a name."],
    ["credit card", "The till has a button for this already."],
    ["doordash", "This one is under Delivery services."],
    ["house VOUCHER", "Another way to pay has this name."],
    ["Campus Eats", "A hidden way to pay has this name."],
  ]) {
    await user.clear(name);
    await user.type(name, typed);
    await user.click(within(dialog).getByRole("button", { name: "Add it" }));
    expect(within(dialog).getByText(why, { exact: false })).toBeVisible();
  }
  expect(saves).toEqual([]);
  await user.clear(name);
  await user.type(name, " Staff meal ");
  await user.click(within(dialog).getByRole("button", { name: "Add it" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saves).toEqual([
    [
      { id: "voucher", name: "House voucher", shown: true },
      { id: "campus", name: "Campus Eats", shown: false },
      { name: "Staff meal", shown: true },
    ],
  ]);
  expect(await list()).toHaveTextContent("Staff meal");
});

it("puts a delivery service on the till and takes it off again", async () => {
  const user = userEvent.setup();
  show();
  const doorDash = await screen.findByRole("switch", {
    name: "Show DoorDash on the till",
  });
  expect(screen.getAllByRole("switch", { checked: false })).toHaveLength(4);
  await user.click(doorDash);
  await waitFor(() => expect(doorDash).toBeChecked());
  expect(services).toEqual(["DOORDASH"]);
  await user.click(
    screen.getByRole("switch", { name: "Show Grubhub on the till" }),
  );
  await waitFor(() => expect(services).toEqual(["DOORDASH", "GRUBHUB"]));
  await user.click(doorDash);
  await waitFor(() => expect(services).toEqual(["GRUBHUB"]));
  // The restaurant's own stay as they were.
  expect(tenders.map(({ name }) => name)).toEqual([
    "House voucher",
    "Campus Eats",
  ]);
  expect(
    screen.getByRole("list", { name: "Always on the till" }),
  ).toHaveTextContent(/^CashCard$/);
});

it("names all three as always there while the backend can't choose", async () => {
  services = undefined;
  show();
  await list();
  expect(screen.queryByText("Delivery services")).toBeNull();
  expect(
    screen.getByRole("list", { name: "Always on the till" }),
  ).toHaveTextContent("CashCardGrubhubDoorDashUber Eats");
});

it("hides one, shows one again and renames one", async () => {
  const user = userEvent.setup();
  show();
  const campus = await screen.findByRole("switch", {
    name: "Show Campus Eats on the till",
  });
  expect(campus).not.toBeChecked();
  await user.click(campus);
  await waitFor(() => expect(campus).toBeChecked());
  await user.click(
    screen.getByRole("switch", { name: "Show House voucher on the till" }),
  );
  await waitFor(() =>
    expect(saves.at(-1)?.map(({ shown }) => shown)).toEqual([false, true]),
  );

  await user.click(screen.getByRole("button", { name: "Rename Campus Eats" }));
  const dialog = await screen.findByRole("dialog");
  const name = within(dialog).getByLabelText("Name on the button");
  await user.clear(name);
  await user.type(name, "Campus Dining");
  await user.click(within(dialog).getByRole("button", { name: "Save name" }));
  await waitFor(() => expect(saves.at(-1)?.[1].name).toBe("Campus Dining"));
});

it("moves one up for the till", async () => {
  const user = userEvent.setup();
  show();
  await user.click(
    await screen.findByRole("button", {
      name: "More actions for Campus Eats",
    }),
  );
  await user.click(await screen.findByRole("menuitem", { name: "Move up" }));
  await waitFor(() =>
    expect(saves.at(-1)?.map(({ id }) => id)).toEqual(["campus", "voucher"]),
  );
});

it("says that somebody else changed them, and starts from the newer list", async () => {
  const user = userEvent.setup();
  show();
  await list();
  tenders = [...tenders, { id: "late", name: "Late one", shown: true }];
  version += 1;
  const voucher = screen.getByRole("switch", {
    name: "Show House voucher on the till",
  });
  await user.click(voucher);
  expect(
    await screen.findByText(/Someone else changed the ways to pay/),
  ).toBeVisible();
  expect(await list()).toHaveTextContent("Late one");
  await user.click(voucher);
  await waitFor(() => expect(saves.at(-1)).toHaveLength(3));
});

it("adds no more than the till shows", async () => {
  tenders = Array.from({ length: 15 }, (_, i) => ({
    id: `${i}`,
    name: `Way ${i}`,
    shown: true,
  }));
  show();
  await list();
  expect(
    screen.getByRole("button", { name: "Add a way to pay" }),
  ).toBeDisabled();
  expect(screen.getByText(/shows at most 15 of your own/)).toBeVisible();
});

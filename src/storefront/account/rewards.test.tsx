import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { expect, test } from "vitest";
import { server } from "@/api/mock-server";
import { Rewards } from "./rewards";

const joined = {
  programEnabled: true,
  status: "JOINED",
  balance: 175,
  balanceValue: "5.00",
  qualifyingPoints: 175,
  tier: { name: "Silver" },
  nextTier: { name: "Gold", minPoints: 200, pointsNeeded: 25 },
};
const serve = (member: object, rewards: object[] = []) =>
  server.use(
    http.get("*/api/v1/loyalty/me", () => HttpResponse.json(member)),
    http.get("*/api/v1/loyalty/me/rewards", () =>
      HttpResponse.json({ rewards }),
    ),
    http.get("*/api/v1/loyalty/me/transactions", () =>
      HttpResponse.json({
        transactions: [
          { id: "t1", type: "EARN_REVERSAL", points: -22, balanceAfter: 175 },
        ],
      }),
    ),
  );
const show = () =>
  render(
    <Rewards
      restaurant="Lotus"
      lines={["Earn 2 points for every $1 you spend."]}
      currency="USD"
      locationId="loc"
    />,
  );

test("with the program off, nothing about points is shown", async () => {
  serve({ programEnabled: false, status: "NOT_JOINED" });
  show();
  expect(
    await screen.findByText("Lotus has no rewards program right now."),
  ).toBeInTheDocument();
  expect(screen.queryByText(/points/)).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});

test("someone who has not joined sees how it works and joins", async () => {
  serve({ programEnabled: true, status: "NOT_JOINED", balance: 0 });
  server.use(
    http.post("*/api/v1/loyalty/me/join", () => HttpResponse.json(joined)),
  );
  show();
  expect(
    await screen.findByText("Earn 2 points for every $1 you spend."),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Join rewards" }));
  expect(await screen.findByText("You are a member. Welcome.")).toBeVisible();
  expect(screen.getByText("175 points")).toBeInTheDocument();
});

test("a member sees the server's balance, value, tier and what is left to the next", async () => {
  serve(joined, [
    { id: "r1", name: "Free chiya", pointsCost: 100, unlocked: true },
    {
      id: "r2",
      name: "$10 off",
      type: "AMOUNT_OFF",
      amountOff: "10.00",
      pointsCost: 200,
      unlocked: false,
      reason: "NOT_ENOUGH_POINTS",
      pointsNeeded: 25,
    },
  ]);
  show();
  const standing = await screen.findByRole("region", { name: "Lotus rewards" });
  expect(within(standing).getByText("175 points")).toBeInTheDocument();
  expect(
    within(standing).getByText("Up to $5.00 off an order now"),
  ).toBeInTheDocument();
  expect(within(standing).getByText("Silver member")).toBeInTheDocument();
  expect(
    within(standing).getByText("25 points to go for Gold"),
  ).toBeInTheDocument();
  const bar = within(standing).getByRole("progressbar");
  expect(bar).toHaveAttribute("value", "175");
  expect(bar).toHaveAttribute("max", "200");

  const rewards = screen.getByRole("region", { name: "Rewards" });
  const [ready, short] = within(rewards).getAllByRole("listitem");
  expect(ready).toHaveTextContent("Ready to use at checkout");
  expect(short).toHaveTextContent("$10.00 off your order");
  expect(short).toHaveTextContent("25 points to go");

  const history = screen.getByRole("region", { name: "Points history" });
  expect(
    await within(history).findByText(
      "Points taken back: the order was cancelled or refunded",
    ),
  ).toBeInTheDocument();
  expect(within(history).getByText("−22")).toBeInTheDocument();
});

test("a member leaves after confirming, and is told what is kept", async () => {
  serve(joined);
  server.use(
    http.post("*/api/v1/loyalty/me/leave", () =>
      HttpResponse.json({
        ...joined,
        status: "LEFT",
        leftAt: "2026-03-20T12:00:00Z",
      }),
    ),
  );
  show();
  await userEvent.click(
    await screen.findByRole("button", { name: "Leave rewards" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Yes, leave the program" }),
  );
  expect(
    await screen.findByText(/Your 175 points and history are kept/),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Join again" })).toBeVisible();
});

test("the birthday is saved as a month and a day", async () => {
  serve(joined);
  let sent: unknown;
  server.use(
    http.put("*/api/v1/loyalty/me/birthday", async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ ...joined, birthMonth: 2, birthDay: 29 });
    }),
  );
  show();
  const birthday = await screen.findByRole("region", { name: "Your birthday" });
  expect(birthday).toHaveTextContent(/never the year/);
  await userEvent.selectOptions(
    within(birthday).getByLabelText("Month"),
    "February",
  );
  await userEvent.selectOptions(within(birthday).getByLabelText("Day"), "29");
  await userEvent.click(
    within(birthday).getByRole("button", { name: "Save birthday" }),
  );
  expect(await within(birthday).findByRole("status")).toHaveTextContent(
    "Birthday saved.",
  );
  expect(sent).toEqual({ month: 2, day: 29 });
});

// DS-95: the value shown is what the backend says can be used now.
test("162 points in steps of 100 show the $5.00 that can be used, not $8.10", async () => {
  serve({ ...joined, balance: 162, balanceValue: "5.00" });
  show();
  const standing = await screen.findByRole("region", { name: "Lotus rewards" });
  expect(within(standing).getByText("162 points")).toBeVisible();
  expect(
    within(standing).getByText("Up to $5.00 off an order now"),
  ).toBeVisible();
  expect(within(standing).queryByText(/8\.10/)).toBeNull();
});

test("a balance at exactly one step shows that step's value", async () => {
  serve({ ...joined, balance: 100, balanceValue: "5.00" });
  show();
  expect(await screen.findByText("Up to $5.00 off an order now")).toBeVisible();
});

test("a balance below one step shows no money value", async () => {
  serve({ ...joined, balance: 62, balanceValue: "0.00" });
  show();
  const standing = await screen.findByRole("region", { name: "Lotus rewards" });
  expect(within(standing).getByText("62 points")).toBeVisible();
  expect(within(standing).queryByText(/\$/)).toBeNull();
  expect(
    within(standing).getByText("Not enough yet to take money off an order"),
  ).toBeVisible();
});

test("with paying by points off, no money value and no note are shown", async () => {
  serve({ ...joined, balance: 162, balanceValue: undefined });
  show();
  const standing = await screen.findByRole("region", { name: "Lotus rewards" });
  expect(within(standing).getByText("162 points")).toBeVisible();
  expect(within(standing).queryByText(/\$|Not enough yet/)).toBeNull();
});

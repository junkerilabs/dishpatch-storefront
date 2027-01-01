import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it } from "vitest";
import { useOpenDays } from "@/lib/open-days";
import { PickDayTime, partsOf } from "./pick-day-time";

const zone = "America/New_York";
/** Every quarter hour from 11 am to 9:45 pm, in March's summer time there. */
const allDay = (day: string) =>
  Array.from({ length: 44 }, (_, quarter) =>
    new Date(Date.parse(`${day}T15:00:00Z`) + quarter * 900_000).toISOString(),
  );

function Picker({
  closed = [] as string[],
  isNow,
}: {
  closed?: string[];
  isNow?: (time: string) => boolean;
}) {
  const [time, setTime] = useState<string>();
  const open = useOpenDays({
    first: "2026-03-14",
    last: "2026-03-20",
    read: async (day) => (closed.includes(day) ? [] : allDay(day)),
  });
  return (
    <>
      <PickDayTime
        open={open}
        today="2026-03-14"
        timeZone={zone}
        value={time}
        onPick={setTime}
        isNow={isNow}
      />
      <output>{time}</output>
    </>
  );
}
const day = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`${name}, 2026`) });
const times = () =>
  within(screen.getByRole("group", { name: "Time" }))
    .getAllByRole("button")
    .map((one) => one.textContent);

it("shows the times of one part of the day at a time", async () => {
  render(<Picker />);
  const parts = within(
    await screen.findByRole("group", { name: "Part of the day" }),
  );
  expect(parts.getAllByRole("button").map((one) => one.textContent)).toEqual([
    "Morning",
    "Afternoon",
    "Evening",
  ]);
  expect(times()).toEqual(["11:00 am", "11:15 am", "11:30 am", "11:45 am"]);
  await userEvent.click(parts.getByRole("button", { name: "Evening" }));
  expect(times()).toHaveLength(20);
  await userEvent.click(screen.getByRole("button", { name: "6:30 pm" }));
  expect(screen.getByText("2026-03-14T22:30:00.000Z")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "6:30 pm", pressed: true }),
  ).toBeVisible();
});

it("opens on the part of the day that holds the time it is now", async () => {
  render(<Picker isNow={(time) => time === "2026-03-14T22:30:00.000Z"} />);
  expect(
    await screen.findByRole("button", { name: "Evening", pressed: true }),
  ).toBeVisible();
  expect(screen.getByRole("button", { name: "6:30 pm now" })).toBeDisabled();
});

it("goes by keyboard from day to day, past a closed one, and keeps its place while days are read", async () => {
  render(<Picker closed={["2026-03-16"]} />);
  await waitFor(() => expect(day("March 16th")).toBeDisabled());
  await userEvent.tab();
  expect(day("March 14th")).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}{ArrowRight}");
  expect(day("March 17th")).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  expect(day("March 17th")).toHaveAccessibleName(/selected/);
  expect(day("March 17th")).toHaveFocus();
  expect(await screen.findByText("Tuesday, March 17")).toBeVisible();
});

it("puts a time in its part of the day where the restaurant is", () => {
  expect(
    partsOf(
      [
        "2026-03-14T04:30:00Z",
        "2026-03-14T15:45:00Z",
        "2026-03-14T16:00:00Z",
        "2026-03-14T21:00:00Z",
      ],
      zone,
    ).map((one) => one.name),
  ).toEqual(["After midnight", "Morning", "Afternoon", "Evening"]);
});

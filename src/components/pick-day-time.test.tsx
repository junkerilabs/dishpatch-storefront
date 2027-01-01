import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it } from "vitest";
import { useOpenDays } from "@/lib/open-days";
import { PickDayTime, partsOf } from "./pick-day-time";
import { readDay } from "./type-day";

const zone = "America/New_York";
/** Every quarter hour from 11 am to 9:45 pm, in March's summer time there. */
const allDay = (day: string) =>
  Array.from({ length: 44 }, (_, quarter) =>
    new Date(Date.parse(`${day}T15:00:00Z`) + quarter * 900_000).toISOString(),
  );

function Picker({
  closed = [] as string[],
  isNow,
  failing = [] as string[],
}: {
  closed?: string[];
  failing?: string[];
  isNow?: (time: string) => boolean;
}) {
  const [time, setTime] = useState<string>();
  const open = useOpenDays({
    first: "2026-03-14",
    last: "2026-03-20",
    read: async (day) => {
      if (failing.includes(day)) throw new Error("no answer");
      return closed.includes(day) ? [] : allDay(day);
    },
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
  await waitFor(() => expect(day("March 16")).toBeDisabled());
  await userEvent.tab();
  expect(date()).toHaveFocus();
  await userEvent.tab();
  expect(day("March 14")).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}{ArrowRight}");
  expect(day("March 17")).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  expect(day("March 17")).toHaveAccessibleName(/selected/);
  expect(day("March 17")).toHaveFocus();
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

const date = () => screen.getByRole("textbox", { name: /^Date/ });
const type = async (text: string) => {
  await userEvent.clear(date());
  await userEvent.type(date(), text);
};

it("starts on today, in the field and on the calendar", async () => {
  render(<Picker />);
  await screen.findByRole("group", { name: "Time" });
  expect(date()).toHaveValue("03/14/2026");
  expect(day("March 14")).toHaveAccessibleName(/^Today.*selected$/);
});

it("starts on the first open day when today has no times, and says so", async () => {
  render(<Picker closed={["2026-03-14", "2026-03-15"]} />);
  expect(
    await screen.findByText(
      "Today has no open times, so this starts on Monday, March 16.",
    ),
  ).toBeVisible();
  expect(date()).toHaveValue("03/16/2026");
  await userEvent.click(day("March 18"));
  expect(screen.queryByText(/Today has no open times/)).toBeNull();
});

it("keeps the typed date and the calendar in step", async () => {
  render(<Picker />);
  await screen.findByRole("group", { name: "Time" });
  await type("3/18/2026");
  await waitFor(() => expect(day("March 18")).toHaveAccessibleName(/selected/));
  expect(await screen.findByText("Wednesday, March 18")).toBeVisible();
  expect(date()).toHaveValue("3/18/2026");
  await userEvent.tab();
  expect(date()).toHaveValue("03/18/2026");
  await userEvent.click(day("March 20"));
  expect(date()).toHaveValue("03/20/2026");
  // Without a year, and with Enter.
  await type("3/17{Enter}");
  await waitFor(() => expect(date()).toHaveValue("03/17/2026"));
  expect(day("March 17")).toHaveAccessibleName(/selected/);
});

it.each([
  ["3/16/2026", "No times are open on Monday, March 16. Try another day."],
  ["3/13/2026", "That day has passed. Try a later one."],
  ["3/21/2026", "That is too far ahead. The last day is Friday, March 20."],
  ["soon{Enter}", "Type the date as month/day/year, like 03/14/2026."],
])("does not take %s, and says why", async (text, why) => {
  render(<Picker closed={["2026-03-16"]} />);
  await screen.findByRole("group", { name: "Time" });
  await type(text);
  expect(await screen.findByText(why)).toBeVisible();
  expect(date()).toBeInvalid();
  expect(date()).toHaveAccessibleDescription(why);
  // The day it had stays.
  expect(day("March 14")).toHaveAccessibleName(/selected/);
  expect(screen.getByText("Saturday, March 14")).toBeVisible();
  // Choosing on the calendar settles it.
  await userEvent.click(day("March 18"));
  expect(date()).toBeValid();
  expect(date()).toHaveValue("03/18/2026");
  expect(screen.queryByText(why)).toBeNull();
});

it("shows a typed day that cannot be read, with a way to ask again", async () => {
  render(<Picker failing={["2026-03-18"]} />);
  await screen.findByRole("group", { name: "Time" });
  await type("3/18/2026");
  expect(
    await screen.findByRole("button", { name: "Try again" }),
  ).toBeVisible();
});

it("does not send the form around it on Enter", async () => {
  let sent = 0;
  render(
    <form
      onSubmit={(event) => {
        event.preventDefault();
        sent += 1;
      }}
    >
      <Picker />
      <button type="submit">Book</button>
    </form>,
  );
  await screen.findByRole("group", { name: "Time" });
  await type("3/18/2026{Enter}");
  await waitFor(() => expect(date()).toHaveValue("03/18/2026"));
  expect(sent).toBe(0);
});

it.each([
  ["1/8/2027", "2027-01-08"],
  ["01/08/2027", "2027-01-08"],
  ["1/8/27", "2027-01-08"],
  ["1-8-2027", "2027-01-08"],
  ["1.8.2027", "2027-01-08"],
  ["01082027", "2027-01-08"],
  ["2027-01-08", "2027-01-08"],
  ["Jan 8", "2027-01-08"],
  ["january 8, 2027", "2027-01-08"],
  // The next one, and today itself.
  ["1/3", "2027-01-03"],
  ["12/30", "2026-12-30"],
  ["13/1/2027", undefined],
  ["2/30/2027", undefined],
  ["tomorrow", undefined],
])("reads %s", (typed, read) => {
  expect(readDay(typed, "2026-12-30")).toBe(read);
});

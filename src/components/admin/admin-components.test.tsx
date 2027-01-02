import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { problemText, waitText } from "@/admin/problems";
import { ApiProblem } from "@/api/http";
import { Button, IconButton } from "./button";
import { Chip } from "./chip";
import { ConfirmDialog } from "./confirm-dialog";
import { Field, Input } from "./field";
import { Notice } from "./notice";
import { Pick } from "./pick";
import { ProblemNotice } from "./problem-notice";
import { Segmented } from "./segmented";
import { StatBand } from "./stat-band";
import { Switch } from "./switch";

const problem = (status: number, body: object = {}, headers: object = {}) =>
  new ApiProblem(body, new Response(null, { status, headers: { ...headers } }));

describe("Button", () => {
  it("is a plain button unless it is told to submit", () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute(
      "type",
      "button",
    );
  });

  it("ignores presses while busy, keeps focus, and says it is busy", async () => {
    const press = vi.fn();
    const submit = vi.fn((event: SubmitEvent) => event.preventDefault());
    render(
      <form onSubmit={submit as never}>
        <Button type="submit" busy onClick={press}>
          Saving…
        </Button>
      </form>,
    );
    const button = screen.getByRole("button", { name: "Saving…" });
    button.focus();
    await userEvent.click(button);
    await userEvent.keyboard("{Enter}");
    expect(press).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("does nothing when disabled", async () => {
    const press = vi.fn();
    render(
      <Button disabled onClick={press}>
        Save
      </Button>,
    );
    await userEvent.click(screen.getByRole("button"));
    expect(press).not.toHaveBeenCalled();
  });

  it("names an icon button for people who cannot see the icon", () => {
    render(<IconButton label="Edit dish">x</IconButton>);
    expect(screen.getByRole("button", { name: "Edit dish" })).toBeVisible();
  });
});

describe("Field", () => {
  it("ties the label, the hint and the error to the control", () => {
    render(
      <Field label="Email" hint="For receipts." error="Enter an email.">
        {(props) => <Input {...props} />}
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Email" });
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription("For receipts. Enter an email.");
  });

  it("is valid with no error", () => {
    render(<Field label="Name">{(props) => <Input {...props} />}</Field>);
    expect(screen.getByRole("textbox", { name: "Name" })).toBeValid();
  });
});

describe("Switch", () => {
  it("says what it switches and whether it is on", async () => {
    const press = vi.fn();
    render(<Switch label="Taking orders" checked onClick={press} />);
    const control = screen.getByRole("switch", { name: "Taking orders" });
    expect(control).toBeChecked();
    control.focus();
    await userEvent.keyboard(" ");
    expect(press).toHaveBeenCalledOnce();
  });
});

describe("Pick", () => {
  const options = [
    { value: "s", label: "Small" },
    { value: "m", label: "Medium" },
    { value: "l", label: "Large", disabled: true },
  ] as const;

  it("is a group of radio buttons named by its label", async () => {
    const change = vi.fn();
    render(<Pick label="Size" options={options} value="s" onChange={change} />);
    expect(screen.getByRole("group", { name: "Size" })).toBeVisible();
    expect(screen.getByRole("radio", { name: "Small" })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: "Medium" }));
    expect(change).toHaveBeenCalledWith("m");
  });

  it("cannot pick an option that is not available", async () => {
    const change = vi.fn();
    render(<Pick label="Size" options={options} value="s" onChange={change} />);
    expect(screen.getByRole("radio", { name: "Large" })).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: "Large" }));
    expect(change).not.toHaveBeenCalled();
  });

  it("shows its error and ties it to the group", () => {
    render(
      <Pick
        label="Size"
        options={options}
        value={undefined}
        onChange={() => {}}
        error="Pick a size."
      />,
    );
    expect(
      screen.getByRole("group", { name: "Size" }),
    ).toHaveAccessibleDescription("Pick a size.");
  });
});

describe("Segmented", () => {
  it("marks the chosen view and reports a new choice", async () => {
    const change = vi.fn();
    render(
      <Segmented
        label="Period"
        value="day"
        onChange={change}
        options={[
          { value: "day", label: "Day" },
          { value: "week", label: "Week" },
        ]}
      />,
    );
    expect(screen.getByRole("group", { name: "Period" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Day" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "Week" }));
    expect(change).toHaveBeenCalledWith("week");
  });
});

describe("StatBand", () => {
  it("pairs each number with its label", () => {
    render(
      <StatBand
        label="Today"
        stats={[
          { label: "Orders", value: "42", note: "6 more" },
          { label: "Waiting", value: "0" },
        ]}
      />,
    );
    expect(screen.getAllByRole("term").map((t) => t.textContent)).toEqual([
      "Orders",
      "Waiting",
    ]);
    expect(screen.getAllByRole("definition").map((d) => d.textContent)).toEqual(
      ["42", "6 more", "0"],
    );
  });
});

describe("Chip and Notice", () => {
  it("carry their meaning in words", () => {
    render(
      <>
        <Chip tone="bad">Refused</Chip>
        <Notice tone="bad" title="Not saved" requestId="req-1">
          <p>Try again.</p>
        </Notice>
        <Notice tone="ok">
          <p>Saved.</p>
        </Notice>
      </>,
    );
    expect(screen.getByText("Refused")).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Not savedTry again.Request ID: req-1",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Saved.");
  });
});

describe("problems", () => {
  it("are told in plain words, chosen by status and code", () => {
    expect(problemText(new Error("boom"))).toMatch(/Can’t reach the server/);
    expect(problemText(problem(403))).toBe("Your role does not allow this.");
    expect(problemText(problem(412))).toMatch(/Someone else changed this/);
    expect(problemText(problem(429, {}, { "Retry-After": "45" }))).toBe(
      "Too many attempts. Try again in 45 seconds.",
    );
    expect(problemText(problem(429))).toMatch(/Wait a few minutes/);
    expect(problemText(problem(422, { code: "VALIDATION_FAILED" }))).toMatch(
      /marked fields/,
    );
    expect(problemText(problem(500))).toMatch(/request ID/);
    expect(problemText(problem(409, { title: "Already used" }))).toBe(
      "Already used",
    );
  });

  it("round a wait up to whole minutes", () => {
    expect(waitText(1)).toBe("1 second");
    expect(waitText(60)).toBe("1 minute");
    expect(waitText(61)).toBe("2 minutes");
  });

  it("show the request ID and offer another try", async () => {
    const retry = vi.fn();
    render(
      <ProblemNotice
        error={problem(500, { requestId: "req-9" })}
        onRetry={retry}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Request ID: req-9");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe("ConfirmDialog", () => {
  const show = (props: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Remove this dish?"
        action="Remove dish"
        busyAction="Removing…"
        busy={false}
        onConfirm={onConfirm}
        onClose={onClose}
        {...props}
      >
        <p>Guests stop seeing it.</p>
      </ConfirmDialog>,
    );
    return { onConfirm, onClose };
  };

  it("says what happens and names the action on its button", async () => {
    const { onConfirm, onClose } = show();
    const dialog = screen.getByRole("dialog", { name: "Remove this dish?" });
    expect(dialog).toHaveTextContent("Guests stop seeing it.");
    await userEvent.click(screen.getByRole("button", { name: "Remove dish" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("cannot be confirmed twice or closed while it works", async () => {
    const { onConfirm, onClose } = show({ busy: true });
    expect(screen.getByRole("button", { name: "Removing…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows a refusal inside itself", () => {
    show({ error: problem(403) });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your role does not allow this.",
    );
  });
});

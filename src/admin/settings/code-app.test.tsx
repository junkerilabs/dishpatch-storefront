import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { CodeApp } from "./code-app";

const key = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const refuse = (status: number, code: string, headers?: HeadersInit) =>
  HttpResponse.json({ code, status, title: code }, { status, headers });

/** The backend's answers: the app shows 123456, the password is "right". */
let status: { enabled: boolean; required: boolean; recoveryCodesLeft: number };
let set: number;
let calls: string[];
/** Refuses the next change with this. */
let next: Response | undefined;
const codesOf = (round: number) =>
  Array.from({ length: 10 }, (_, index) => `NEW${round}${index}-CODES`);

beforeEach(() => {
  status = { enabled: false, required: false, recoveryCodesLeft: 0 };
  set = 0;
  calls = [];
  next = undefined;
  const change =
    (
      name: string,
      answer: (sent: { code?: string; currentPassword?: string }) => Response,
    ) =>
    async ({ request }: { request: Request }) => {
      const sent = await request.json();
      calls.push(`${name} ${Object.values(sent as object).join()}`);
      const refusal = next;
      next = undefined;
      return refusal ?? answer(sent as object);
    };
  const wrongCode = () => refuse(422, "INVALID_SECOND_FACTOR_CODE");
  const giveCodes = () => {
    set += 1;
    status = { ...status, enabled: true, recoveryCodesLeft: 10 };
    return HttpResponse.json({ recoveryCodes: codesOf(set) });
  };
  server.use(
    http.get("*/api/v1/me/authenticator", () => HttpResponse.json(status)),
    http.post(
      "*/api/v1/me/authenticator",
      change("start", ({ currentPassword }) =>
        currentPassword === "right"
          ? HttpResponse.json({
              secret: key,
              otpauthUri: `otpauth://totp/Example?secret=${key}`,
              qrCode: "data:image/png;base64,AAAA",
            })
          : refuse(422, "CURRENT_PASSWORD_INCORRECT"),
      ),
    ),
    http.post(
      "*/api/v1/me/authenticator/confirmation",
      change("confirm", ({ code }) =>
        code === "123456" ? giveCodes() : wrongCode(),
      ),
    ),
    http.post(
      "*/api/v1/me/authenticator/recovery-codes",
      change("codes", ({ code }) =>
        code === "123456" ? giveCodes() : wrongCode(),
      ),
    ),
    http.post(
      "*/api/v1/me/authenticator/removal",
      change("off", ({ code }) => {
        if (code !== "123456" && code !== "NEW10-CODES") return wrongCode();
        status = { ...status, enabled: false, recoveryCodesLeft: 0 };
        return new HttpResponse(null, { status: 204 });
      }),
    ),
  );
});

function show() {
  render(
    <Providers>
      <CodeApp />
    </Providers>,
  );
  return userEvent.setup();
}
const press = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(await screen.findByRole("button", { name }));

describe("setting two-step verification up", () => {
  it("asks for the password, then a first code, then shows the recovery codes once", async () => {
    const user = show();
    expect(await screen.findByText("Off")).toBeVisible();
    await press(user, "Set up");
    await user.keyboard("{Enter}");
    expect(screen.getByText("Enter your current password.")).toBeVisible();
    await user.keyboard("wrong{Enter}");
    expect(await screen.findByText("Incorrect password.")).toBeVisible();
    await user.clear(screen.getByLabelText("Password"));
    await user.keyboard("right{Enter}");

    // The backend's own picture, and the key to type.
    expect(
      await screen.findByRole("img", {
        name: "QR code for your authentication app",
      }),
    ).toHaveAttribute("src", "data:image/png;base64,AAAA");
    expect(
      screen.getByText("ABCD EFGH IJKL MNOP QRST UVWX YZ23 4567"),
    ).toBeVisible();
    const code = screen.getByLabelText("6-digit code");
    expect(code).toHaveFocus();
    await user.keyboard("12a34{Enter}");
    expect(code).toHaveValue("1234");
    expect(screen.getByText("Enter the 6-digit code.")).toBeVisible();
    await user.keyboard("00{Enter}");
    expect(await screen.findByText(/Incorrect or used code\./)).toBeVisible();
    expect(code).toHaveValue("");
    await user.type(code, "123456{Enter}");

    const codes = await screen.findByRole("region", {
      name: "Recovery codes",
    });
    await waitFor(() => expect(codes).toHaveFocus());
    expect(
      within(codes)
        .getAllByRole("listitem")
        .map((one) => one.textContent),
    ).toEqual(codesOf(1));
    // The key is gone from the page.
    expect(document.body.innerHTML).not.toContain(key);
    expect(calls).toEqual([
      "start wrong",
      "start right",
      "confirm 123400",
      "confirm 123456",
    ]);

    await press(user, "Done");
    expect(await screen.findByText("10 recovery codes left")).toBeVisible();
    expect(screen.getByText("On")).toBeVisible();
    expect(screen.queryByText("NEW10-CODES")).toBeNull();
  });

  it("copies and downloads the recovery codes", async () => {
    const files: Blob[] = [];
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: (file: Blob) => {
          files.push(file);
          return "blob:codes";
        },
        revokeObjectURL: vi.fn(),
      }),
    );
    const names: string[] = [];
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        names.push(this.download);
      });
    const user = show();
    await press(user, "Set up");
    await user.keyboard("right{Enter}");
    await user.type(
      await screen.findByLabelText("6-digit code"),
      "123456{Enter}",
    );
    await press(user, "Copy");
    expect(await screen.findByText("Copied")).toBeVisible();
    expect(await navigator.clipboard.readText()).toBe(codesOf(1).join("\n"));
    await press(user, "Download");
    expect(names).toEqual(["recovery-codes.txt"]);
    expect(await files[0].text()).toContain(codesOf(1).join("\n"));
    click.mockRestore();
  });

  it("starts again when the time to finish ran out", async () => {
    const user = show();
    await press(user, "Set up");
    await user.keyboard("right{Enter}");
    next = refuse(409, "SECOND_FACTOR_NOT_SET_UP");
    await user.type(
      await screen.findByLabelText("6-digit code"),
      "123456{Enter}",
    );
    expect(
      await screen.findByText("Setup timed out. Start again."),
    ).toBeVisible();
    expect(screen.getByLabelText("Password")).toHaveFocus();
  });

  it("shows the app as on when it was set up in another window", async () => {
    const user = show();
    await press(user, "Set up");
    status = { enabled: true, required: false, recoveryCodesLeft: 10 };
    next = refuse(409, "SECOND_FACTOR_ALREADY_SET_UP");
    await user.keyboard("right{Enter}");
    expect(await screen.findByText("On")).toBeVisible();
    expect(screen.getByRole("button", { name: "Turn off" })).toBeVisible();
  });

  it("says how long to wait after too many tries", async () => {
    const user = show();
    await press(user, "Set up");
    next = refuse(429, "RATE_LIMITED", { "Retry-After": "60" });
    await user.keyboard("right{Enter}");
    expect(
      await screen.findByText("Too many attempts. Try again in 1 minute."),
    ).toBeVisible();
  });

  it("leaves everything as it was on Cancel", async () => {
    const user = show();
    await press(user, "Set up");
    await press(user, "Cancel");
    const again = await screen.findByRole("button", { name: "Set up" });
    // The keyboard goes on from here, not from the top of the page.
    await user.tab();
    expect(again).toHaveFocus();
    expect(calls).toEqual([]);
  });
});

describe("two-step verification that is on", () => {
  beforeEach(() => {
    status = { enabled: true, required: false, recoveryCodesLeft: 2 };
  });

  it("generates new recovery codes for a code from the app", async () => {
    const user = show();
    expect(await screen.findByText("2 recovery codes left")).toBeVisible();
    await press(user, "Generate recovery codes");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(
      "Your current recovery codes will stop working.",
    );
    await user.type(
      within(dialog).getByLabelText("6-digit code"),
      "123456{Enter}",
    );
    expect(await screen.findByText("NEW10-CODES")).toBeVisible();
    expect(calls).toEqual(["codes 123456"]);
  });

  it("turns off with a code or a recovery code", async () => {
    const user = show();
    await press(user, "Turn off");
    const dialog = screen.getByRole("dialog");
    const code = within(dialog).getByLabelText("6-digit code or recovery code");
    await user.type(code, "{Enter}");
    expect(calls).toEqual([]);
    await user.type(code, "nope{Enter}");
    expect(
      await within(dialog).findByText(/Incorrect or used code\./),
    ).toBeVisible();
    await user.type(code, " NEW10-CODES {Enter}");
    expect(
      await screen.findByText("Two-step verification is off."),
    ).toBeVisible();
    expect(calls).toEqual(["off nope", "off NEW10-CODES"]);
    expect(screen.getByRole("button", { name: "Set up" })).toBeVisible();
  });

  it("cannot be turned off where the restaurant asks everyone for a code", async () => {
    status = { enabled: true, required: true, recoveryCodesLeft: 0 };
    show();
    expect(
      await screen.findByText(/^Required by your restaurant\./),
    ).toBeVisible();
    expect(screen.getByText(/^No recovery codes left\./)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Turn off" })).toBeNull();
  });

  it("says so when the restaurant began to ask for it meanwhile", async () => {
    const user = show();
    await press(user, "Turn off");
    status = { ...status, required: true };
    next = refuse(409, "SECOND_FACTOR_REQUIRED_BY_RESTAURANT");
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "123456{Enter}");
    expect(
      await within(dialog).findByText(
        "Your restaurant requires two-step verification.",
      ),
    ).toBeVisible();
  });
});

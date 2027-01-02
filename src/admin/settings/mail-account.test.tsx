import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { MailAccount } from "./mail-account";

const path = "*/api/v1/admin/mail-account";
const refuse = (status: number, code: string, errors?: object[]) =>
  HttpResponse.json(
    { code, status, title: `Title of ${code}`, errors },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

const own = {
  ownAccount: true,
  host: "smtp.pasta.example",
  port: 587,
  tlsMode: "STARTTLS",
  username: "orders",
  passwordSet: true,
  fromAddress: "orders@pasta.example",
  fromName: "Pasta Place",
};
let saved: Record<string, unknown>;
let version: number;
let sent: { body: Record<string, unknown>; version: string | null }[];
let tests: number;
const answer = () =>
  HttpResponse.json(saved, { headers: { ETag: `"${version}"` } });

beforeEach(() => {
  saved = { ownAccount: false };
  version = 0;
  sent = [];
  tests = 0;
  server.use(
    http.get(path, answer),
    http.put(path, async ({ request }) => {
      const { password, ...body } = (await request.json()) as Record<
        string,
        unknown
      >;
      const tag = request.headers.get("If-Match");
      sent.push({ body: { ...body, password }, version: tag });
      if (tag !== `"${version}"`) return refuse(412, "PRECONDITION_FAILED");
      version += 1;
      saved = { ...body, ownAccount: true, passwordSet: true };
      return answer();
    }),
    http.delete(path, () => {
      saved = { ownAccount: false };
      version = 0;
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${path}/test-emails`, () => {
      tests += 1;
      return new HttpResponse(null, { status: 204 });
    }),
  );
});

const show = () =>
  render(
    <Providers>
      <MailAccount />
    </Providers>,
  );
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const fill = async () => {
  await userEvent.type(
    await screen.findByLabelText("Sender name"),
    "Pasta Place",
  );
  await userEvent.type(
    screen.getByLabelText("Sender address"),
    "orders@pasta.example",
  );
  await userEvent.type(
    screen.getByLabelText("SMTP server"),
    "smtp.pasta.example",
  );
  await userEvent.type(screen.getByLabelText("Username"), "orders");
};

describe("the restaurant's own email account", () => {
  it("says whose address is used until one is set, and offers no test", async () => {
    show();
    expect(
      await screen.findByText("Sending from Heyord’s address."),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Send test email" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove account" })).toBeNull();
  });

  it("saves an account, says it works, and forgets the password it was typed with", async () => {
    show();
    await fill();
    await userEvent.type(screen.getByLabelText("Password"), "app password");
    await press("Connect");
    expect(await screen.findByText(/^Connected\./)).toBeVisible();
    expect(sent).toEqual([
      {
        version: '"0"',
        body: {
          fromName: "Pasta Place",
          fromAddress: "orders@pasta.example",
          host: "smtp.pasta.example",
          tlsMode: "STARTTLS",
          port: 587,
          username: "orders",
          password: "app password",
        },
      },
    ]);
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(
      screen.getByText("Leave blank to keep the saved password."),
    ).toBeVisible();
    expect(screen.getByText("orders@pasta.example")).toBeVisible();
  });

  it("does not send what cannot be right, and says so under the fields", async () => {
    show();
    await screen.findByLabelText("Sender name");
    await userEvent.type(screen.getByLabelText("SMTP server"), "my server");
    await userEvent.clear(screen.getByLabelText("Port"));
    await userEvent.type(screen.getByLabelText("Port"), "70000");
    await press("Connect");
    expect(await screen.findByText("Enter the name guests see.")).toBeVisible();
    expect(screen.getByText("Enter the address guests see.")).toBeVisible();
    expect(
      screen.getByText("Enter a server name, such as smtp.example.com."),
    ).toBeVisible();
    expect(screen.getByText("Enter a port, such as 587.")).toBeVisible();
    expect(screen.getByText("Enter the username.")).toBeVisible();
    expect(sent).toEqual([]);
  });

  it("moves the usual port with the security, but keeps one typed by hand", async () => {
    show();
    const security = await screen.findByLabelText("Security");
    const port = screen.getByLabelText("Port");
    await userEvent.selectOptions(security, "TLS (or SSL)");
    expect(port).toHaveValue("465");
    await userEvent.selectOptions(security, "STARTTLS");
    expect(port).toHaveValue("587");
    await userEvent.clear(port);
    await userEvent.type(port, "2525");
    await userEvent.selectOptions(security, "TLS (or SSL)");
    expect(port).toHaveValue("2525");
  });

  it("asks for the password again under its field when the server wants it", async () => {
    saved = own;
    version = 1;
    server.use(http.put(path, () => refuse(422, "MAIL_PASSWORD_REQUIRED")));
    show();
    await screen.findByLabelText("SMTP server");
    await press("Connect");
    expect(
      await screen.findByText("Enter the password for this account."),
    ).toBeVisible();
    expect(screen.getByLabelText("Password")).toHaveFocus();
    expect(screen.queryByText("Not saved")).toBeNull();
  });

  it("puts the server's refusal of a field under it", async () => {
    saved = own;
    version = 1;
    server.use(
      http.put(path, () =>
        refuse(400, "VALIDATION_FAILED", [
          { field: "fromAddress", message: "Not an address" },
        ]),
      ),
    );
    show();
    await screen.findByLabelText("SMTP server");
    await press("Connect");
    expect(await screen.findByText("Not an address")).toBeVisible();
    expect(screen.queryByText("Not saved")).toBeNull();
  });

  it("says why an account does not work and keeps what was typed", async () => {
    server.use(http.put(path, () => refuse(422, "MAIL_SIGN_IN_REFUSED")));
    show();
    await fill();
    await press("Connect");
    expect(await screen.findByText("Not saved")).toBeVisible();
    expect(screen.getByText("Title of MAIL_SIGN_IN_REFUSED")).toBeVisible();
    expect(screen.getByLabelText("SMTP server")).toHaveValue(
      "smtp.pasta.example",
    );
  });

  it("when someone else changed it, keeps the form and saves on the second try", async () => {
    saved = own;
    version = 1;
    show();
    const name = await screen.findByLabelText("Sender name");
    await userEvent.clear(name);
    await userEvent.type(name, "Pasta Palace");
    version = 2;
    await press("Connect");
    expect(await screen.findByText("Someone else changed this")).toBeVisible();
    await press("Load the newer version");
    await waitFor(() =>
      expect(screen.queryByText("Someone else changed this")).toBeNull(),
    );
    expect(name).toHaveValue("Pasta Palace");
    await press("Connect");
    expect(await screen.findByText(/^Connected\./)).toBeVisible();
    expect(sent.map((one) => one.version)).toEqual(['"1"', '"2"']);
    // Left empty, so the saved password is kept.
    expect(sent[1].body.password).toBeUndefined();
  });

  it("emails the owner a test, and says when it could not", async () => {
    saved = own;
    version = 1;
    show();
    await screen.findByLabelText("Sender name");
    await press("Send test email");
    expect(await screen.findByText(/^Test email sent/)).toBeVisible();
    expect(tests).toBe(1);

    server.use(
      http.post(`${path}/test-emails`, () => refuse(422, "MAIL_NOT_ACCEPTED")),
    );
    await press("Send test email");
    expect(
      await screen.findByText("The test email was not sent"),
    ).toBeVisible();
    expect(screen.queryByText(/^Test email sent/)).toBeNull();
  });

  it("removes the account only after asking", async () => {
    saved = own;
    version = 1;
    show();
    await screen.findByLabelText("Sender name");
    await press("Remove account");
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );
    expect(saved).toBe(own);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await press("Remove account");
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Remove account",
      }),
    );
    expect(
      await screen.findByText("Removed. Guest emails now come from Heyord."),
    ).toBeVisible();
    expect(screen.getByLabelText("SMTP server")).toHaveValue("");
    expect(
      screen.queryByRole("button", { name: "Send test email" }),
    ).toBeNull();
  });

  it("keeps the question open when it could not be removed", async () => {
    saved = own;
    version = 1;
    server.use(http.delete(path, () => refuse(500, "INTERNAL_ERROR")));
    show();
    await screen.findByLabelText("Sender name");
    await press("Remove account");
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Remove account",
      }),
    );
    expect(await screen.findByText("Not removed")).toBeVisible();
  });

  it("offers another try when it cannot be loaded", async () => {
    server.use(http.get(path, () => refuse(400, "BROKEN")));
    show();
    expect(
      await screen.findByText("Email account could not be loaded"),
    ).toBeVisible();
    server.use(http.get(path, answer));
    await press("Try again");
    expect(await screen.findByLabelText("SMTP server")).toBeVisible();
  });
});

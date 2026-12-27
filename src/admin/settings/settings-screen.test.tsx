import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { ActivityLog } from "./activity-log";
import { SettingsScreen } from "./settings-screen";

const address = { pathname: "/admin/settings", search: "" };
const push = vi.fn((href: string) => {
  address.search = href.split("?")[1] ?? "";
});
vi.mock("next/navigation", () => ({
  usePathname: () => address.pathname,
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace: vi.fn() }),
}));

const signedIn = {
  status: "signedIn",
  profile: { id: "o", roles: ["OWNER"] } as {
    id: string;
    roles: string[];
    managedLocationIds?: string[];
  },
};
const changeOwnPassword = vi.fn();
const signOut = vi.fn();
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => signedIn,
  changeOwnPassword: (...args: unknown[]) => changeOwnPassword(...args),
  signOut: (...args: unknown[]) => signOut(...args),
}));

const refuse = (status: number, code: string, errors?: object[]) =>
  HttpResponse.json(
    { code, status, title: code, errors },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

let emails: Record<string, unknown> & { version: number };
let sent: { body: Record<string, unknown>; version: string | null }[];
let autoAccept: boolean;
let acknowledgedAt: string | undefined;
beforeEach(() => {
  address.pathname = "/admin/settings";
  address.search = "";
  push.mockClear();
  changeOwnPassword.mockReset();
  signOut.mockReset();
  signedIn.profile = { id: "o", roles: ["OWNER"] };
  emails = {
    orderConfirmed: true,
    orderReady: true,
    orderOutForDelivery: false,
    replyTo: "hello@example.test",
    version: 3,
  };
  sent = [];
  autoAccept = false;
  acknowledgedAt = undefined;
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [{ id: "loc-maple", name: "Maple Avenue" }],
      }),
    ),
    http.get("*/api/v1/locations/:id", () =>
      HttpResponse.json({ id: "loc-maple", name: "Maple Avenue" }),
    ),
    http.get("*/api/v1/admin/locations/:id", () =>
      HttpResponse.json({
        id: "loc-maple",
        name: "Maple Avenue",
        currency: "USD",
        timeZone: "America/Chicago",
        taxRate: "0.0825",
        autoAcceptOrders: autoAccept,
      }),
    ),
    http.get("*/api/v1/locations/:id/email-settings", () => {
      const { version, ...body } = emails;
      return HttpResponse.json(body, { headers: { ETag: `"${version}"` } });
    }),
    http.put("*/api/v1/locations/:id/email-settings", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      const version = request.headers.get("If-Match");
      sent.push({ body, version });
      if (version !== `"${emails.version}"`)
        return refuse(412, "PRECONDITION_FAILED");
      emails = { ...body, version: emails.version + 1 };
      return HttpResponse.json(body, {
        headers: { ETag: `"${emails.version}"` },
      });
    }),
    http.get("*/api/v1/locations/:id/fees", () =>
      HttpResponse.json({
        feePayer: "CUSTOMER_SERVICE_FEE_AND_SURCHARGE",
        effectiveFeePayer: "CUSTOMER_PLATFORM_FEE",
        dishpatchFeeTiers: {
          locationOwn: false,
          tiers: [{ foodSubtotalFrom: "0.00", dishpatchFee: "0.99" }],
        },
        surcharge: {
          allowedHere: true,
          creditCardRate: "0.03",
          acknowledgedAt,
        },
        surchargeGap: [
          {
            card: "CREDIT",
            customerPays: "45.49",
            creditCardSurcharge: "1.20",
            creditCardSurchargeRate: "0.03",
            estimatedProcessingFee: "1.62",
            restaurantKeeps: "42.68",
          },
          {
            card: "DEBIT",
            customerPays: "44.29",
            creditCardSurcharge: "0.00",
            estimatedProcessingFee: "1.58",
            restaurantKeeps: "41.72",
          },
        ],
      }),
    ),
    http.post("*/api/v1/locations/:id/fees/surcharge-acknowledgement", () => {
      acknowledgedAt = "2026-12-20T18:00:00Z";
      return HttpResponse.json({
        feePayer: "CUSTOMER_PLATFORM_FEE",
        effectiveFeePayer: "CUSTOMER_PLATFORM_FEE",
        surcharge: { allowedHere: true, acknowledgedAt },
      });
    }),
    http.get("*/api/v1/admin/billing", () =>
      HttpResponse.json({
        content: [
          {
            locationId: "loc-maple",
            name: "Maple Avenue",
            plan: "Standard",
            state: {
              state: "TRIAL_ENDING",
              daysLeft: 3,
              warning: "The trial ends in 3 days.",
            },
          },
        ],
        page: { size: 50, number: 0, totalElements: 1, totalPages: 1 },
      }),
    ),
  );
});

const show = () =>
  render(
    <Providers>
      <SettingsScreen />
    </Providers>,
  );
const open = (tab: string) => {
  address.search = `tab=${tab}`;
  return show();
};

describe("order emails", () => {
  it("shows what is saved, and that two emails are always sent", async () => {
    open("emails");
    expect(
      await screen.findByRole("switch", { name: "Order accepted" }),
    ).toBeChecked();
    expect(
      screen.getByRole("switch", { name: "Ready for pickup" }),
    ).toBeChecked();
    expect(
      screen.getByRole("switch", { name: "Out for delivery" }),
    ).not.toBeChecked();
    expect(screen.getByLabelText("Reply-to address")).toHaveValue(
      "hello@example.test",
    );
    expect(screen.getByText("Order placed, and order cancelled")).toBeVisible();
    expect(screen.getByText("Always on")).toBeVisible();
    // The location is named, since the settings are one location's.
    expect(screen.getByText("Maple Avenue")).toBeVisible();
  });

  it("turns an email off and saves it with the version it read", async () => {
    const user = userEvent.setup();
    open("emails");
    await user.click(
      await screen.findByRole("switch", { name: "Ready for pickup" }),
    );
    await user.click(screen.getByRole("button", { name: "Save order emails" }));
    expect(await screen.findByText(/^Saved\./)).toBeVisible();
    expect(sent).toEqual([
      {
        version: '"3"',
        body: {
          orderConfirmed: true,
          orderReady: false,
          orderOutForDelivery: false,
          replyTo: "hello@example.test",
        },
      },
    ]);
  });

  it("an empty reply address is left out, and a wrong one is not sent", async () => {
    const user = userEvent.setup();
    open("emails");
    const reply = await screen.findByLabelText("Reply-to address");
    await user.clear(reply);
    await user.type(reply, "not an address");
    await user.click(screen.getByRole("button", { name: "Save order emails" }));
    expect(
      await screen.findByText("Enter an email address, or leave this empty."),
    ).toBeVisible();
    expect(sent).toEqual([]);
    await user.clear(reply);
    await user.click(screen.getByRole("button", { name: "Save order emails" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).not.toHaveProperty("replyTo");
  });

  it("puts the server's refusal of the reply address under the field", async () => {
    server.use(
      http.put("*/api/v1/locations/:id/email-settings", () =>
        refuse(400, "VALIDATION_FAILED", [
          { field: "replyTo", message: "This address cannot get mail." },
        ]),
      ),
    );
    const user = userEvent.setup();
    open("emails");
    await screen.findByRole("switch", { name: "Order accepted" });
    await user.click(screen.getByRole("button", { name: "Save order emails" }));
    expect(
      await screen.findByText("This address cannot get mail."),
    ).toBeVisible();
  });

  it("when someone else changed it, keeps the switches and saves on the second try", async () => {
    const user = userEvent.setup();
    open("emails");
    await user.click(
      await screen.findByRole("switch", { name: "Order accepted" }),
    );
    // Someone else saves first.
    emails = { ...emails, version: 4 };
    await user.click(screen.getByRole("button", { name: "Save order emails" }));
    expect(await screen.findByText("Someone else changed this")).toBeVisible();
    expect(
      screen.getByRole("switch", { name: "Order accepted" }),
    ).not.toBeChecked();
    await user.click(
      screen.getByRole("button", { name: "Load the newer version" }),
    );
    await waitFor(() =>
      expect(screen.queryByText("Someone else changed this")).toBeNull(),
    );
    await user.click(screen.getByRole("button", { name: "Save order emails" }));
    expect(await screen.findByText(/^Saved\./)).toBeVisible();
    expect(sent.map((one) => one.version)).toEqual(['"3"', '"4"']);
    expect(sent[1].body.orderConfirmed).toBe(false);
  });

  it("says that the accepted email arrives beside the confirmation when orders accept themselves", async () => {
    autoAccept = true;
    open("emails");
    expect(
      await screen.findByText(/arrives right beside the “order placed” one/),
    ).toBeVisible();
  });

  it("does not say so when staff accept orders by hand", async () => {
    open("emails");
    await screen.findByRole("switch", { name: "Order accepted" });
    expect(screen.queryByText(/arrives right beside/)).toBeNull();
  });
});

describe("fees and tax", () => {
  it("shows an owner who pays, read-only, and what counts now", async () => {
    open("fees");
    expect(
      await screen.findByText(
        "Guests pay a service fee and a credit card surcharge.",
      ),
    ).toBeVisible();
    expect(
      screen.getAllByText(/Only Coneeko changes this\. Ask Coneeko/)[0],
    ).toBeVisible();
    // The location's state stopped allowing the surcharge.
    expect(screen.getByText("guests pay a service fee")).toBeVisible();
    const fee = screen.getByRole("table", { name: "The Coneeko fee" });
    expect(within(fee).getByText("$0.99")).toBeVisible();
    // Nothing on the tab changes a fee.
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("shows the tax rate and where it is changed", async () => {
    open("fees");
    expect(await screen.findByText("8.25%")).toBeVisible();
    expect(
      screen.getByText(
        /An owner sets the tax rate with the location’s details/,
      ),
    ).toBeVisible();
  });

  it("lets an owner read the surcharge notice, with the server's figures, and accept it", async () => {
    const user = userEvent.setup();
    open("fees");
    const gap = await screen.findByRole("table", {
      name: "A $40.00 order, by card",
    });
    const credit = within(gap).getByRole("row", { name: /Credit card/ });
    expect(credit).toHaveTextContent("$45.49");
    expect(credit).toHaveTextContent("$1.20 (3%)");
    expect(credit).toHaveTextContent("$42.68");
    expect(
      within(gap).getByRole("row", { name: /Debit card/ }),
    ).toHaveTextContent("$41.72");
    await user.click(
      screen.getByRole("button", { name: "I have read this and accept it" }),
    );
    expect(
      await screen.findByText(/Accepted on December 20, 2026/),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "I have read this and accept it" }),
    ).toBeNull();
  });

  it("a manager sees the tax, and is told the fees are the owner's", async () => {
    signedIn.profile = {
      id: "m",
      roles: ["MANAGER"],
      managedLocationIds: ["loc-maple"],
    };
    let askedForFees = false;
    server.use(
      http.get("*/api/v1/locations/:id/fees", () => {
        askedForFees = true;
        return refuse(403, "FORBIDDEN");
      }),
    );
    open("fees");
    expect(await screen.findByText("8.25%")).toBeVisible();
    expect(
      screen.getByText("Only an owner sees who pays the fees."),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /accept/ })).toBeNull();
    expect(askedForFees).toBe(false);
  });
});

describe("the plan", () => {
  it("lists each location's plan with the backend's warning, read-only", async () => {
    open("plan");
    const table = await screen.findByRole("table", { name: "Plans" });
    const row = await within(table).findByRole("row", { name: /Maple Avenue/ });
    expect(row).toHaveTextContent("Standard");
    expect(row).toHaveTextContent("Trial ending");
    expect(row).toHaveTextContent("3 days left");
    expect(screen.getByText("The trial ends in 3 days.")).toBeVisible();
    expect(
      screen.getByText(/Only Coneeko changes a plan\. Ask Coneeko/),
    ).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("security", () => {
  const fill = async (
    user: ReturnType<typeof userEvent.setup>,
    current: string,
    next: string,
    again = next,
  ) => {
    await user.type(screen.getByLabelText("Current password"), current);
    await user.type(screen.getByLabelText("New password"), next);
    await user.type(screen.getByLabelText("New password again"), again);
    await user.click(screen.getByRole("button", { name: "Change password" }));
  };

  it("changes the password and says the other devices are signed out", async () => {
    changeOwnPassword.mockResolvedValue(undefined);
    const user = userEvent.setup();
    open("security");
    await fill(user, "old-password", "a-new-password");
    expect(
      await screen.findByText(
        "Password changed. Your other devices are signed out.",
      ),
    ).toBeVisible();
    expect(changeOwnPassword).toHaveBeenCalledWith({
      currentPassword: "old-password",
      newPassword: "a-new-password",
    });
    expect(screen.getByLabelText("Current password")).toHaveValue("");
  });

  it("checks the new password before sending it", async () => {
    const user = userEvent.setup();
    open("security");
    await fill(user, "old-password", "a-new-password", "another-password");
    expect(
      screen.getByText("The two new passwords are not the same."),
    ).toBeVisible();
    expect(changeOwnPassword).not.toHaveBeenCalled();
  });

  it("says when the current password is wrong", async () => {
    const { ApiProblem } = await import("@/api/http");
    changeOwnPassword.mockRejectedValue(
      new ApiProblem(
        { code: "CURRENT_PASSWORD_INCORRECT" },
        new Response(null, { status: 422 }),
      ),
    );
    const user = userEvent.setup();
    open("security");
    await fill(user, "wrong", "a-new-password");
    expect(
      await screen.findByText("That is not your current password."),
    ).toBeVisible();
  });

  it("asks before signing out everywhere, and says what stops", async () => {
    signOut.mockResolvedValue(undefined);
    const user = userEvent.setup();
    open("security");
    await user.click(
      screen.getByRole("button", { name: "Sign out everywhere" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(
      "You are signed out on every device, this one too",
    );
    expect(signOut).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "Sign out everywhere" }),
    );
    await waitFor(() => expect(signOut).toHaveBeenCalledWith(true));
  });

  it("leads an owner to the activity log, and a manager nowhere", async () => {
    const { unmount } = open("security");
    expect(
      screen.getByRole("link", { name: "Open the activity log" }),
    ).toHaveAttribute("href", "/admin/activity");
    unmount();
    signedIn.profile = {
      id: "m",
      roles: ["MANAGER"],
      managedLocationIds: ["loc-maple"],
    };
    open("security");
    expect(screen.getByLabelText("Current password")).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Open the activity log" }),
    ).toBeNull();
  });
});

describe("the tabs", () => {
  it("keep the chosen part in the address", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("tab", { name: "Plan" }));
    expect(push).toHaveBeenCalledWith("/admin/settings?tab=plan");
  });
});

describe("the activity log", () => {
  it("reads in plain words, with who, when and how it ended", async () => {
    address.pathname = "/admin/activity";
    server.use(
      http.get("*/api/v1/admin/users", () =>
        HttpResponse.json({ content: [{ id: "u-1", name: "Asha Gurung" }] }),
      ),
      http.get("*/api/v1/audit-events", () =>
        HttpResponse.json({
          content: [
            {
              id: "e-1",
              action: "ORDER_EMAIL_SETTINGS_CHANGED",
              actorType: "USER",
              actorId: "u-1",
              outcome: "SUCCESS",
              occurredAt: "2026-12-20T18:00:00Z",
            },
            {
              id: "e-2",
              action: "SIGN_IN_FAILED",
              actorType: "USER",
              actorId: "u-gone",
              outcome: "FAILURE",
              occurredAt: "2026-12-20T17:00:00Z",
            },
            {
              id: "e-3",
              action: "LOCATION_FEE_PAYER_CHANGED",
              actorType: "OPERATOR",
              actorId: "op-1",
              outcome: "SUCCESS",
              occurredAt: "2026-12-20T16:00:00Z",
            },
          ],
          page: { size: 50, number: 0, totalElements: 120, totalPages: 3 },
        }),
      ),
    );
    render(
      <Providers>
        <ActivityLog />
      </Providers>,
    );
    const table = await screen.findByRole("table", { name: "Activity" });
    const first = await within(table).findByRole("row", {
      name: /Changed which order emails are sent/,
    });
    await waitFor(() => expect(first).toHaveTextContent("Asha Gurung"));
    expect(first).toHaveTextContent("Dec 20, 2026");
    expect(first).toHaveTextContent("Done");
    const failed = within(table).getByRole("row", {
      name: /Tried to sign in with a wrong password/,
    });
    expect(failed).toHaveTextContent("Someone no longer on the team");
    expect(failed).toHaveTextContent("Failed");
    expect(
      within(table).getByRole("row", { name: /Changed who pays the fees/ }),
    ).toHaveTextContent("Coneeko");
    // No code is shown as it is.
    expect(table).not.toHaveTextContent(/[A-Z]+_[A-Z]+/);
    expect(screen.getByText("Showing 1–3 of 120")).toBeVisible();
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/admin/activity?page=2",
    );
  });
});

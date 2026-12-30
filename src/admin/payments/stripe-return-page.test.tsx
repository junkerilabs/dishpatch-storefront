import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PaymentAccountResponse,
  ProfileResponse,
} from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { StripeReturnPage } from "./stripe-return-page";

const address = { search: "" };
const replace = vi.fn((href: string) => {
  address.search = href.split("?")[1] ?? "";
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/payments/stripe",
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push: vi.fn(), replace }),
}));
const signedIn = {
  status: "signedIn",
  profile: { id: "o", roles: ["OWNER"] } as ProfileResponse,
};
vi.mock("@/api/session", async (original) => ({
  ...(await original<typeof import("@/api/session")>()),
  useSession: () => signedIn,
}));

const refuse = (status: number, code: string) =>
  HttpResponse.json(
    { code, status, title: code },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

let account: PaymentAccountResponse;
let completed: unknown[];
let completeWith: number;
let started: string[];
let startWith: number;
// The page is left by sending a form: the test reads what would be sent.
const leave = vi.spyOn(HTMLFormElement.prototype, "submit");
const sentForm = () => {
  const form = document.body.querySelector("form[method=post]");
  return {
    action: form?.getAttribute("action"),
    ...Object.fromEntries(new FormData(form as HTMLFormElement)),
  };
};
beforeEach(() => {
  address.search = "location=loc-maple&back=return";
  replace.mockClear();
  leave.mockReset().mockImplementation(() => {});
  for (const form of document.body.querySelectorAll("form[method=post]"))
    form.remove();
  signedIn.profile = { id: "o", roles: ["OWNER"] };
  account = { state: "ACTIVE", accountId: "acct_1", payoutsEnabled: true };
  completed = [];
  completeWith = 200;
  started = [];
  startWith = 200;
  const base = "*/api/v1/admin/locations/:id/payments";
  server.use(
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [{ id: "loc-maple", name: "Maple Avenue" }],
      }),
    ),
    http.get(`${base}/account`, () => HttpResponse.json(account)),
    http.post(`${base}/onboarding`, () => {
      started.push("onboarding");
      return startWith === 200
        ? HttpResponse.json({
            url: "https://accounts.stripe.com/r/acct_1#alu_test_1",
          })
        : refuse(startWith, "STRIPE_UNAVAILABLE");
    }),
    http.post(`${base}/connect-existing`, () => {
      started.push("existing");
      return startWith === 200
        ? HttpResponse.json({
            url: "https://connect.stripe.com/oauth/authorize?state=st_1",
          })
        : refuse(startWith, "PAYMENT_CONNECT_REFUSED");
    }),
    http.post(`${base}/connect-existing/complete`, async ({ request }) => {
      completed.push(await request.json());
      if (completeWith !== 200)
        return refuse(
          completeWith,
          completeWith === 409
            ? "PAYMENT_ACCOUNT_EXISTS"
            : "PAYMENT_CONNECT_REFUSED",
        );
      account = { state: "ACTIVE", accountId: "acct_1", payoutsEnabled: true };
      return HttpResponse.json(account);
    }),
  );
});

const show = () =>
  render(
    <Providers>
      <StripeReturnPage />
    </Providers>,
  );

describe("coming back from Stripe's set-up", () => {
  it("says card payments are ready when they are", async () => {
    show();
    expect(await screen.findByText("Card payments are ready")).toBeVisible();
    expect(
      screen.getByText(/Guests can pay by card at Maple Avenue/),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Go to Payments" }),
    ).toHaveAttribute("href", "/admin/payments?location=loc-maple");
    expect(screen.queryByRole("button", { name: /Stripe/ })).toBeNull();
  });

  it("offers to continue when the owner came back early", async () => {
    account = { state: "ONBOARDING", accountId: "acct_1" };
    const user = userEvent.setup();
    show();
    expect(
      await screen.findByText("The set-up is not finished yet"),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Check again" })).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: "Continue the set-up on Stripe" }),
    );
    await waitFor(() => expect(leave).toHaveBeenCalled());
    expect(sentForm()).toEqual({
      action: "/settings/payments/leave",
      to: "https://accounts.stripe.com/r/acct_1#alu_test_1",
      location: "loc-maple",
    });
    expect(started).toEqual(["onboarding"]);
  });

  it("lists what Stripe still needs when it is not satisfied", async () => {
    account = {
      state: "RESTRICTED",
      accountId: "acct_1",
      chargesEnabled: false,
      requirementsDue: ["external_account"],
    };
    show();
    expect(
      await screen.findByText(
        "Card payments are off until Stripe has more from you",
      ),
    ).toBeVisible();
    expect(screen.getByText("A bank account for payouts")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Give Stripe what it needs" }),
    ).toBeVisible();
  });

  it("says an old set-up link is old, and starts a new one", async () => {
    address.search = "location=loc-maple&back=refresh";
    account = { state: "ONBOARDING", accountId: "acct_1" };
    show();
    expect(
      await screen.findByText("That set-up link no longer works"),
    ).toBeVisible();
    expect(
      await screen.findByRole("button", {
        name: "Continue the set-up on Stripe",
      }),
    ).toBeVisible();
  });

  it("says so when Stripe does not answer", async () => {
    account = { state: "NOT_STARTED" };
    startWith = 502;
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Set up with Stripe" }),
    );
    expect(
      await screen.findByText("Stripe did not answer. Try again in a minute."),
    ).toBeVisible();
    expect(leave).not.toHaveBeenCalled();
  });
});

describe("connecting an account the owner already has", () => {
  it("starts at Stripe, for a location without an account", async () => {
    account = { state: "NOT_STARTED" };
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", {
        name: "Connect a Stripe account you already have",
      }),
    );
    await waitFor(() => expect(leave).toHaveBeenCalled());
    expect(sentForm()).toEqual({
      action: "/settings/payments/leave",
      to: "https://connect.stripe.com/oauth/authorize?state=st_1",
      location: "loc-maple",
    });
  });

  it("says when that is not available", async () => {
    account = { state: "NOT_STARTED" };
    startWith = 422;
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", {
        name: "Connect a Stripe account you already have",
      }),
    );
    expect(
      await screen.findByText(/is not available here\. Set up with Stripe/),
    ).toBeVisible();
  });

  it("sends Stripe's answer once and takes it out of the address", async () => {
    address.search = "location=loc-maple&back=connected&code=ac_1&state=st_1";
    account = { state: "NOT_STARTED" };
    show();
    expect(screen.getByText("Connecting your Stripe account…")).toBeVisible();
    expect(await screen.findByText("Card payments are ready")).toBeVisible();
    expect(completed).toEqual([{ state: "st_1", code: "ac_1" }]);
    expect(replace).toHaveBeenCalledWith(
      "/admin/payments/stripe?location=loc-maple&back=connected",
    );
  });

  it("says a used or old link no longer works, and offers a new start", async () => {
    address.search = "location=loc-maple&back=connected&code=ac_1&state=st_old";
    account = { state: "NOT_STARTED" };
    completeWith = 422;
    show();
    expect(await screen.findByText("That link no longer works")).toBeVisible();
    expect(screen.getByText(/works once, for 15 minutes/)).toBeVisible();
    expect(
      await screen.findByRole("button", {
        name: "Connect a Stripe account you already have",
      }),
    ).toBeVisible();
  });

  it("shows the account when it was connected already", async () => {
    address.search = "location=loc-maple&back=connected&code=ac_1&state=st_1";
    completeWith = 409;
    show();
    expect(await screen.findByText("Card payments are ready")).toBeVisible();
    expect(screen.queryByText("That link no longer works")).toBeNull();
  });

  it("says so when the owner declined, and sends nothing", async () => {
    address.search =
      "location=loc-maple&back=connected&error=access_denied&state=st_1";
    account = { state: "NOT_STARTED" };
    show();
    expect(
      await screen.findByText("The account was not connected"),
    ).toBeVisible();
    expect(screen.getByText(/Nothing was changed/)).toBeVisible();
    expect(
      await screen.findByRole("button", { name: "Set up with Stripe" }),
    ).toBeVisible();
    expect(completed).toEqual([]);
  });
});

describe("an operator inside the restaurant", () => {
  beforeEach(() => {
    signedIn.profile = {
      id: "operator-access",
      roles: ["OWNER"],
      operator: "ADMIN",
    } as ProfileResponse;
  });

  it("starts Stripe's set-up, and is not offered the owner's existing account", async () => {
    account = { state: "NOT_STARTED" };
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Set up with Stripe" }),
    );
    await waitFor(() => expect(leave).toHaveBeenCalled());
    expect(started).toEqual(["onboarding"]);
    expect(
      screen.queryByRole("button", {
        name: "Connect a Stripe account you already have",
      }),
    ).toBeNull();
    expect(
      screen.getByText(
        /Only the owner connects a Stripe account the restaurant already has\. Keep the console open/,
      ),
    ).toBeVisible();
  });

  it("never sends Stripe's answer for an existing account", async () => {
    address.search = "location=loc-maple&back=connected&code=ac_1&state=st_1";
    account = { state: "NOT_STARTED" };
    show();
    expect(
      await screen.findByText(
        "Only the owner connects a Stripe account the restaurant already has.",
      ),
    ).toBeVisible();
    expect(completed).toEqual([]);
    expect(replace).toHaveBeenCalledWith(
      "/admin/payments/stripe?location=loc-maple&back=connected",
    );
  });
});

it("is for owners only", async () => {
  signedIn.profile = { id: "m", roles: ["MANAGER"] };
  address.search = "location=loc-maple&back=connected&code=ac_1&state=st_1";
  show();
  expect(
    await screen.findByText("Only an owner sets up card payments"),
  ).toBeVisible();
  expect(completed).toEqual([]);
});

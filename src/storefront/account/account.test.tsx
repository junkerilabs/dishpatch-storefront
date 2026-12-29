import { render, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProfileResponseRolesItem } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import type { Session } from "@/api/session";
import { Account } from "./account";
import { AccountFrame } from "./account-frame";

let session: Session;
vi.mock("@/api/session", () => ({ useSession: () => session }));
const replace = vi.fn();
const router = { replace };
let pathname = "/account";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => router,
}));

const signedInAs = (role: ProfileResponseRolesItem): Session => ({
  status: "signedIn",
  profile: {
    id: "u1",
    name: "Asha Rai",
    email: "asha@example.test",
    emailVerified: true,
    roles: [role],
  },
});
/** The backend: a customer's own things, refused to everyone else. */
function backend(answer?: () => Response) {
  const asked: string[] = [];
  const reply = (path: string, body: object) =>
    http.get(`*/api/v1${path}`, () => {
      asked.push(path);
      if (answer) return answer();
      return session.status === "signedIn" &&
        session.profile.roles?.includes("CUSTOMER")
        ? HttpResponse.json(body)
        : HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 });
    });
  server.use(
    reply("/me/addresses", { content: [] }),
    reply("/me/email-preferences", { orderUpdates: true }),
  );
  return asked;
}
const show = (title = "Your account") =>
  render(
    <AccountFrame title={title} rewards>
      <Account countryCode="US" />
    </AccountFrame>,
  );
const cards = () =>
  screen.getAllByRole("region").map((card) => card.querySelector("h2"));
const pagesShown = () =>
  screen.getAllByRole("link").map((link) => link.textContent);

afterEach(() => {
  replace.mockClear();
  pathname = "/account";
});

describe("the account page", () => {
  it.each(["OWNER", "MANAGER", "STAFF"] as const)(
    "shows %s their own details only, and asks for nothing a customer has",
    async (role) => {
      session = signedInAs(role);
      const asked = backend();
      show();
      expect(cards().map((heading) => heading?.textContent)).toEqual([
        "Personal details",
        "Change email",
        "Change password",
      ]);
      expect(pagesShown()).toEqual(["Profile"]);
      // Time for an answer to arrive, had anything been asked.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole("alert")).toBeNull();
      expect(asked).toEqual([]);
      expect(replace).not.toHaveBeenCalled();
    },
  );

  it("shows a customer their addresses and order emails too", async () => {
    session = signedInAs("CUSTOMER");
    backend();
    show();
    expect(await screen.findByText(/No saved addresses yet/)).toBeVisible();
    await waitFor(() => expect(screen.getByRole("switch")).toBeChecked());
    expect(cards()).toHaveLength(5);
    expect(pagesShown()).toEqual(["Orders", "Profile", "Rewards"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("still tells a customer when their things could not be read", async () => {
    session = signedInAs("CUSTOMER");
    backend(() => HttpResponse.json({ code: "INTERNAL" }, { status: 500 }));
    show();
    expect(
      await screen.findByText(/We could not read your addresses/),
    ).toBeVisible();
    expect(
      await screen.findByText(/We could not read your email settings/),
    ).toBeVisible();
  });
});

describe("a customer's other account pages", () => {
  it.each(["/account/orders", "/account/rewards"])(
    "take someone who works here from %s to their profile",
    (path) => {
      pathname = path;
      session = signedInAs("OWNER");
      backend();
      show("Your orders");
      expect(replace).toHaveBeenCalledWith("/account");
      expect(screen.queryByRole("heading")).toBeNull();
    },
  );

  it("open for a customer", () => {
    pathname = "/account/orders";
    session = signedInAs("CUSTOMER");
    backend();
    show("Your orders");
    expect(
      screen.getByRole("heading", { level: 1, name: "Your orders" }),
    ).toBeVisible();
    expect(replace).not.toHaveBeenCalled();
  });
});

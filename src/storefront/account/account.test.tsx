import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProfileResponseRolesItem } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import type { Session } from "@/api/session";
import { Account } from "./account";
import { AccountFrame } from "./account-frame";

let session: Session;
vi.mock("@/api/session", () => ({
  useSession: () => session,
  profileChanged: () => {},
}));
const replace = vi.fn();
const router = { replace };
let pathname = "/account";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => router,
}));

const signedInAs = (
  role: ProfileResponseRolesItem,
  phone?: string,
): Session => ({
  status: "signedIn",
  profile: {
    id: "u1",
    name: "Asha Rai",
    email: "asha@example.test",
    emailVerified: true,
    roles: [role],
    phone,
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
    reply("/locations/l-1/saved-cards", []),
    reply("/me/email-preferences", { orderUpdates: true }),
  );
  return asked;
}
const locations = [{ id: "l-1", name: "Main Street" }];
const show = (title = "Your account") =>
  render(
    <AccountFrame title={title} rewards>
      <Account countryCode="US" locations={locations} />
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

  it("shows a customer their addresses, saved cards and order emails too", async () => {
    session = signedInAs("CUSTOMER");
    backend();
    show();
    expect(await screen.findByText(/No saved addresses yet/)).toBeVisible();
    await waitFor(() => expect(screen.getByRole("switch")).toBeChecked());
    expect(await screen.findByText(/No saved cards yet/)).toBeVisible();
    expect(cards()).toHaveLength(6);
    expect(pagesShown()).toEqual(["Orders", "Profile", "Rewards"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("still tells a customer when their things could not be read", async () => {
    session = signedInAs("CUSTOMER");
    backend(() => HttpResponse.json({ code: "INTERNAL" }, { status: 500 }));
    show();
    expect(
      await screen.findByText(/Your addresses couldn't be loaded/),
    ).toBeVisible();
    expect(
      await screen.findByText(/Your email settings couldn't be loaded/),
    ).toBeVisible();
  });
});

describe("the mobile number", () => {
  function profile() {
    const changes: unknown[] = [];
    server.use(
      http.get("*/api/v1/me", () =>
        HttpResponse.json({ id: "u1" }, { headers: { ETag: '"3"' } }),
      ),
      http.patch("*/api/v1/me", async ({ request }) => {
        changes.push(await request.json());
        return HttpResponse.json({ id: "u1" });
      }),
    );
    return changes;
  }
  const open = (phone?: string) => {
    session = signedInAs("CUSTOMER", phone);
    backend();
    show();
    const details = within(
      screen.getByRole("region", { name: "Personal details" }),
    );
    return {
      user: userEvent.setup(),
      details,
      field: details.getByLabelText("Mobile number (optional)"),
      save: details.getByRole("button", { name: "Save changes" }),
    };
  };

  it("is saved in full, and can be corrected", async () => {
    const changes = profile();
    const { user, details, field, save } = open("+12175550123");
    expect(field).toHaveValue("(217) 555-0123");
    await user.clear(field);
    await user.type(field, "217 555 0188");
    await user.click(save);
    expect(await details.findByText("Saved.")).toBeVisible();
    expect(changes).toEqual([{ name: "Asha Rai", phone: "+12175550188" }]);
  });

  it("is taken off the account when emptied", async () => {
    const changes = profile();
    const { user, details, field, save } = open("+12175550123");
    await user.clear(field);
    await user.click(save);
    expect(await details.findByText("Saved.")).toBeVisible();
    expect(changes).toEqual([{ name: "Asha Rai", phone: null }]);
  });

  it("is left alone when only the name changes", async () => {
    const changes = profile();
    const { user, details, save } = open("+12175550123");
    await user.type(details.getByLabelText("Full name"), " Gurung");
    await user.click(save);
    expect(await details.findByText("Saved.")).toBeVisible();
    expect(changes).toEqual([{ name: "Asha Rai Gurung" }]);
  });

  it("is said to be wrong beside it, and nothing is sent", async () => {
    const changes = profile();
    const { user, details, field, save } = open();
    await user.type(field, "555");
    await user.click(save);
    expect(details.getByRole("alert")).toHaveTextContent(/too short/);
    expect(field).toHaveAccessibleDescription(/too short/);
    expect(changes).toEqual([]);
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

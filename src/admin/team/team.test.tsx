import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileResponse } from "@/api/generated/model";
import { server } from "@/api/mock-server";
import { Providers } from "@/lib/providers";
import { PersonPage } from "./person-page";
import { Team } from "./team";

const address = { id: "sam", search: "" };
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/settings",
  useParams: () => ({ id: address.id }),
  useSearchParams: () => new URLSearchParams(address.search),
  useRouter: () => ({ push, replace: vi.fn() }),
}));

const signedIn = {
  status: "signedIn",
  profile: { id: "olga", roles: ["OWNER"] } as ProfileResponse,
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

type Person = {
  id: string;
  name: string;
  /** None for an employee who only has a PIN. */
  email?: string;
  roles: string[];
  status: string;
  invitedAt?: string;
};
const person = (id: string, name: string, role: string): Person => ({
  id,
  name,
  email: `${id}@example.test`,
  roles: [role],
  status: "ACTIVE",
});

let people: Person[];
let waiting: string[];
let places: string[];
let calls: string[];
let refusal: string | undefined;
beforeEach(() => {
  address.id = "sam";
  address.search = "";
  push.mockClear();
  signedIn.profile = { id: "olga", roles: ["OWNER"] };
  people = [
    person("sam", "Sam Staff", "STAFF"),
    person("gus", "Gus Guest", "CUSTOMER"),
    person("olga", "Olga Owner", "OWNER"),
    person("mia", "Mia Manager", "MANAGER"),
    {
      ...person("ned", "Ned New", "STAFF"),
      invitedAt: "2026-12-20T18:00:00Z",
    },
  ];
  waiting = ["ned"];
  places = ["loc-maple"];
  calls = [];
  refusal = undefined;
  server.use(
    http.get("*/api/v1/admin/users", ({ request }) => {
      const invited = new URL(request.url).searchParams.get("invited");
      return HttpResponse.json({
        content: people.filter(
          (one) => invited === null || waiting.includes(one.id),
        ),
      });
    }),
    http.post("*/api/v1/admin/users/invitations", async ({ request }) => {
      const body = (await request.json()) as Record<string, string>;
      calls.push(`invite ${body.name} <${body.email}> as ${body.role}`);
      if (refusal) return refuse(409, refusal);
      const invited = { ...person("new", body.name, body.role) };
      people.push(invited);
      waiting.push("new");
      return HttpResponse.json(invited, { status: 201 });
    }),
    http.post("*/api/v1/admin/users", async ({ request }) => {
      const body = (await request.json()) as Record<string, string>;
      calls.push(`add ${body.name} ${body.pin} at ${body.locationId}`);
      if (refusal) return refuse(422, refusal);
      const { email: _none, ...added } = person("new", body.name, "STAFF");
      people.push(added);
      return HttpResponse.json(added, { status: 201 });
    }),
    http.put("*/api/v1/admin/users/:id/pin", async ({ request, params }) => {
      const { pin } = (await request.json()) as { pin: string };
      calls.push(`pin ${params.id} ${pin}`);
      if (refusal) return refuse(422, refusal);
      return new HttpResponse(null, { status: 204 });
    }),
    http.put(
      "*/api/v1/admin/users/:id/employee-number",
      async ({ request, params }) => {
        const { employeeNumber } = (await request.json()) as {
          employeeNumber?: string;
        };
        calls.push(`number ${params.id} ${employeeNumber ?? ""}`.trim());
        if (refusal) return refuse(409, refusal);
        const found = people.find((one) => one.id === params.id) as Person;
        return HttpResponse.json(Object.assign(found, { employeeNumber }));
      },
    ),
    http.put("*/api/v1/admin/users/:id/email", async ({ request, params }) => {
      const { email } = (await request.json()) as { email: string };
      calls.push(`email ${params.id} ${email}`);
      if (refusal) return refuse(409, refusal);
      const found = people.find((one) => one.id === params.id) as Person;
      Object.assign(found, { email, invitedAt: "2026-12-20T18:00:00Z" });
      waiting.push(found.id);
      return HttpResponse.json(found);
    }),
    http.put("*/api/v1/admin/users/:id/role", async ({ request, params }) => {
      const { role } = (await request.json()) as { role: string };
      calls.push(`role ${params.id} ${role}`);
      if (refusal) return refuse(409, refusal);
      const found = people.find((one) => one.id === params.id) as Person;
      found.roles = [role];
      return HttpResponse.json(found);
    }),
    http.put("*/api/v1/admin/users/:id/status", async ({ request, params }) => {
      const { status } = (await request.json()) as { status: string };
      calls.push(`status ${params.id} ${status}`);
      if (refusal) return refuse(409, refusal);
      const found = people.find((one) => one.id === params.id) as Person;
      found.status = status;
      return HttpResponse.json(found);
    }),
    http.get("*/api/v1/locations", () =>
      HttpResponse.json({
        content: [
          { id: "loc-maple", name: "Maple Avenue" },
          { id: "loc-river", name: "Riverside" },
        ],
      }),
    ),
    http.get("*/api/v1/users/:id/locations", () =>
      HttpResponse.json({ locationIds: places }),
    ),
    http.put("*/api/v1/locations/:location/staff/:id", ({ params }) => {
      calls.push(`give ${params.location} to ${params.id}`);
      places = [...places, String(params.location)];
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete("*/api/v1/locations/:location/staff/:id", ({ params }) => {
      calls.push(`take ${params.location} from ${params.id}`);
      places = places.filter((one) => one !== params.location);
      return new HttpResponse(null, { status: 204 });
    }),
  );
});

const showTeam = () =>
  render(
    <Providers>
      <Team me={signedIn.profile} locationId="loc-maple" />
    </Providers>,
  );
const showPerson = (id: string) => {
  address.id = id;
  return render(
    <Providers>
      <PersonPage />
    </Providers>,
  );
};
const asManager = () => {
  signedIn.profile = { id: "mia", roles: ["MANAGER"] };
};

describe("the Team tab", () => {
  it("lists the staff, owners first, without guests", async () => {
    showTeam();
    await screen.findByRole("link", { name: "Sam Staff" });
    const table = screen.getByRole("table", { name: "Team" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/Olga Owner \(you\).*Owner.*Active/),
      expect.stringMatching(/Mia Manager.*Manager.*Active/),
      expect.stringMatching(/Ned New.*Staff.*Invited.*Sent Dec/),
      expect.stringMatching(/Sam Staff.*Staff.*Active/),
    ]);
    expect(screen.queryByText("Gus Guest")).toBeNull();
    expect(screen.getByRole("link", { name: "Sam Staff" })).toHaveAttribute(
      "href",
      "/admin/settings/team/sam?location=loc-maple",
    );
  });

  it("lets an owner invite a manager, and opens their page", async () => {
    const user = userEvent.setup();
    showTeam();
    await user.click(await screen.findByRole("button", { name: "Invite" }));
    const dialog = screen.getByRole("dialog", { name: "Invite team member" });
    // Nothing is sent until the name and the address are there.
    await user.click(
      within(dialog).getByRole("button", { name: "Send invitation" }),
    );
    expect(within(dialog).getByText("Enter a name.")).toBeVisible();
    expect(within(dialog).getByText("Enter an email address.")).toBeVisible();
    expect(calls).toEqual([]);

    await user.type(within(dialog).getByLabelText("Name"), "Pat Cook");
    await user.type(within(dialog).getByLabelText("Email"), "pat@example.test");
    await user.click(within(dialog).getByRole("radio", { name: "Manager" }));
    expect(within(dialog).getByText(/Can also manage the menu/)).toBeVisible();
    await user.click(
      within(dialog).getByRole("button", { name: "Send invitation" }),
    );
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        "/admin/settings/team/new?location=loc-maple&invited=1",
      ),
    );
    expect(calls).toEqual(["invite Pat Cook <pat@example.test> as MANAGER"]);
  });

  it("offers a manager only Staff to invite", async () => {
    asManager();
    const user = userEvent.setup();
    showTeam();
    await user.click(await screen.findByRole("button", { name: "Invite" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByRole("radio")).toBeNull();
    expect(
      within(dialog).getByText(/Only an owner can invite managers and owners/),
    ).toBeVisible();
    await user.type(within(dialog).getByLabelText("Name"), "Pat Cook");
    await user.type(within(dialog).getByLabelText("Email"), "pat@example.test");
    await user.click(
      within(dialog).getByRole("button", { name: "Send invitation" }),
    );
    await waitFor(() =>
      expect(calls).toEqual(["invite Pat Cook <pat@example.test> as STAFF"]),
    );
  });

  it("says so when the address already has an account", async () => {
    refusal = "USER_ALREADY_EXISTS";
    const user = userEvent.setup();
    showTeam();
    await user.click(await screen.findByRole("button", { name: "Invite" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "Sam");
    await user.type(within(dialog).getByLabelText("Email"), "sam@example.test");
    await user.click(
      within(dialog).getByRole("button", { name: "Send invitation" }),
    );
    expect(
      await within(dialog).findByText(/This email already has an account/),
    ).toBeVisible();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("a person's page", () => {
  it("lets an owner change a role, after saying it signs them out", async () => {
    const user = userEvent.setup();
    showPerson("sam");
    await user.click(await screen.findByRole("radio", { name: "Manager" }));
    const dialog = screen.getByRole("dialog", {
      name: "Change Sam Staff’s role to Manager?",
    });
    expect(
      within(dialog).getByText(/signed out on every device/),
    ).toBeVisible();
    expect(calls).toEqual([]);
    await user.click(
      within(dialog).getByRole("button", { name: "Change role" }),
    );
    expect(await screen.findByText("Role changed to Manager.")).toBeVisible();
    expect(calls).toEqual(["role sam MANAGER"]);
    expect(screen.getByRole("radio", { name: "Manager" })).toBeChecked();
  });

  it("keeps the role when the question is turned down", async () => {
    const user = userEvent.setup();
    showPerson("sam");
    await user.click(await screen.findByRole("radio", { name: "Owner" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(calls).toEqual([]);
    expect(screen.getByRole("radio", { name: "Staff" })).toBeChecked();
  });

  it("shows why the backend refused a role", async () => {
    refusal = "STAFF_EMAIL_NOT_VERIFIED";
    const user = userEvent.setup();
    showPerson("sam");
    await user.click(await screen.findByRole("radio", { name: "Manager" }));
    await user.click(screen.getByRole("button", { name: "Change role" }));
    expect(
      await screen.findByText(/needs to confirm their email first/),
    ).toBeVisible();
    // The page behind the question still shows the role they have.
    expect(
      screen.getByRole("radio", { name: "Staff", hidden: true }),
    ).toBeChecked();
  });

  it("offers an owner nothing on their own page, the last owner least of all", async () => {
    showPerson("olga");
    expect(
      await screen.findByText("You can’t change your own role."),
    ).toBeVisible();
    expect(
      screen.getByText("You can’t deactivate your own account."),
    ).toBeVisible();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: /account/ })).toBeNull();
    expect(
      screen.getByText(/Owners have access to all locations/),
    ).toBeVisible();
  });

  it("keeps the only owner who can sign in, for a second owner too", async () => {
    people.push({
      ...person("otto", "Otto Owner", "OWNER"),
      status: "DISABLED",
    });
    signedIn.profile = { id: "otto", roles: ["OWNER"] };
    showPerson("olga");
    expect(
      await screen.findAllByText(/This is the only active owner/),
    ).toHaveLength(2);
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("gives a manager Staff only, and no say over locations or owners", async () => {
    asManager();
    const view = showPerson("sam");
    expect(await screen.findByRole("radio", { name: "Staff" })).toBeChecked();
    expect(screen.queryByRole("radio", { name: "Manager" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Locations" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Deactivate account" }),
    ).toBeVisible();
    view.unmount();

    showPerson("olga");
    expect(
      await screen.findByText("Only an owner can change the role of owners."),
    ).toBeVisible();
    expect(
      screen.getByText("Only an owner can change an owner’s access."),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /account/ })).toBeNull();
  });

  it("resets the code app of someone who lost their phone, after a question", async () => {
    let answer: string | undefined;
    server.use(
      http.delete("*/api/v1/admin/users/:id/authenticator", ({ params }) => {
        calls.push(`reset ${params.id}`);
        return answer
          ? refuse(409, answer)
          : new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    showPerson("sam");
    const open = await screen.findByRole("button", {
      name: "Reset two-step verification",
    });
    await user.click(open);
    const dialog = screen.getByRole("dialog", {
      name: "Reset two-step verification for Sam Staff?",
    });
    expect(calls).toEqual([]);
    await user.click(
      within(dialog).getByRole("button", {
        name: "Reset two-step verification",
      }),
    );
    expect(
      await screen.findByText(
        /Two-step verification reset. Sam Staff now signs in/,
      ),
    ).toBeVisible();
    expect(calls).toEqual(["reset sam"]);

    answer = "SECOND_FACTOR_NOT_SET_UP";
    await user.click(open);
    const again = await screen.findByRole("dialog");
    await user.click(
      within(again).getByRole("button", {
        name: "Reset two-step verification",
      }),
    );
    expect(
      await within(again).findByText(/doesn’t use two-step/),
    ).toBeVisible();
  });

  it("offers no reset of one's own app, an owner's to a manager, or of someone still invited", async () => {
    const none = () =>
      expect(
        screen.queryByRole("button", { name: "Reset two-step verification" }),
      ).toBeNull();
    let view = showPerson("olga");
    expect(
      await screen.findByText(
        "Manage your two-step verification in Settings > Security.",
      ),
    ).toBeVisible();
    none();
    view.unmount();
    view = showPerson("ned");
    expect(
      await screen.findByRole("heading", { name: "Access" }),
    ).toBeVisible();
    none();
    view.unmount();
    asManager();
    showPerson("olga");
    expect(
      await screen.findByText(
        "Only an owner can reset two-step verification for an owner.",
      ),
    ).toBeVisible();
    none();
  });

  it("lets an owner give and take away a location", async () => {
    const user = userEvent.setup();
    showPerson("sam");
    const maple = await screen.findByRole("checkbox", { name: "Maple Avenue" });
    expect(maple).toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: "Riverside" }));
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Riverside" })).toBeChecked(),
    );
    await user.click(screen.getByRole("checkbox", { name: "Maple Avenue" }));
    await waitFor(() =>
      expect(
        screen.getByRole("checkbox", { name: "Maple Avenue" }),
      ).not.toBeChecked(),
    );
    expect(calls).toEqual(["give loc-river to sam", "take loc-maple from sam"]);
  });

  it("warns when a person has no location", async () => {
    places = [];
    showPerson("sam");
    expect(
      await screen.findByText(
        /Select at least one location. They can’t see anything/,
      ),
    ).toBeVisible();
  });

  it("disables an account after a question, and enables it again", async () => {
    const user = userEvent.setup();
    showPerson("sam");
    await user.click(
      await screen.findByRole("button", { name: "Deactivate account" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Deactivate Sam Staff’s account?",
    });
    expect(
      within(dialog).getByText(/can’t sign in until you reactivate/),
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole("button", { name: "Deactivate account" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Reactivate account" }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Reactivate account",
      }),
    );
    expect(
      await screen.findByRole("button", { name: "Deactivate account" }),
    ).toBeVisible();
    expect(calls).toEqual(["status sam DISABLED", "status sam ACTIVE"]);
  });

  it("says a waiting invitation is waiting, and what was just sent", async () => {
    address.search = "invited=1";
    showPerson("ned");
    expect(await screen.findByText("Invitation sent")).toBeVisible();
    expect(screen.getByText(/Select their locations below/)).toBeVisible();
    expect(screen.getByText(/Not accepted yet/)).toBeVisible();
    expect(screen.getByText("Invited")).toBeVisible();
  });

  it("says so when there is no such person", async () => {
    showPerson("nobody");
    expect(await screen.findByText("Person not found")).toBeVisible();
    expect(screen.getByRole("link", { name: "Team" })).toHaveAttribute(
      "href",
      "/admin/settings?tab=team",
    );
  });
});

describe("an employee without an email", () => {
  const ana = () => {
    const { email: _none, ...added } = person("ana", "Ana Lopez", "STAFF");
    people.push(added);
  };

  it("is added by a manager with a name and a PIN, at a location of theirs", async () => {
    signedIn.profile = {
      id: "mia",
      roles: ["MANAGER"],
      managedLocationIds: ["loc-maple", "loc-river"],
    };
    const user = userEvent.setup();
    showTeam();
    await user.click(
      await screen.findByRole("button", { name: "Add team member" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Add team member",
    });
    const add = within(dialog).getByRole("button", {
      name: "Add team member",
    });
    // The page's own location is offered first.
    await waitFor(() =>
      expect(within(dialog).getByLabelText("Location")).toHaveValue(
        "loc-maple",
      ),
    );
    await user.type(within(dialog).getByLabelText("PIN"), "40a");
    await user.click(add);
    expect(within(dialog).getByText("Enter a name.")).toBeVisible();
    expect(within(dialog).getByText("Use 4 to 6 digits.")).toBeVisible();
    expect(calls).toEqual([]);

    await user.type(within(dialog).getByLabelText("Name"), "Ana Lopez");
    await user.clear(within(dialog).getByLabelText("PIN"));
    await user.type(within(dialog).getByLabelText("PIN"), "4071");
    await user.selectOptions(
      within(dialog).getByLabelText("Location"),
      "Riverside",
    );
    await user.click(add);
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        "/admin/settings/team/new?location=loc-maple&added=1",
      ),
    );
    expect(calls).toEqual(["add Ana Lopez 4071 at loc-river"]);
  });

  it("is not added with a PIN that can't be used", async () => {
    refusal = "PIN_NOT_ACCEPTED";
    const user = userEvent.setup();
    showTeam();
    await user.click(
      await screen.findByRole("button", { name: "Add team member" }),
    );
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "Ana Lopez");
    await user.type(within(dialog).getByLabelText("PIN"), "1234");
    const add = within(dialog).getByRole("button", {
      name: "Add team member",
    });
    await waitFor(() => expect(add).toBeEnabled());
    await user.click(add);
    expect(
      await within(dialog).findByText(/Choose a different one/),
    ).toBeVisible();
    expect(push).not.toHaveBeenCalled();
  });

  it("is listed without an address", async () => {
    ana();
    showTeam();
    expect(
      await screen.findByRole("row", { name: /Ana Lopez.*POS only.*Active/ }),
    ).toBeVisible();
  });

  it("has no role to change and no code app, and is removed and brought back", async () => {
    ana();
    asManager();
    address.search = "added=1";
    const user = userEvent.setup();
    showPerson("ana");
    expect(await screen.findByText("Team member added")).toBeVisible();
    await user.click(
      await screen.findByRole("button", { name: "Deactivate team member" }),
    );
    expect(screen.queryByRole("radio")).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Two-step verification" }),
    ).toBeNull();
    const dialog = screen.getByRole("dialog", {
      name: "Deactivate Ana Lopez?",
    });
    expect(within(dialog).getByText(/hours stay on time sheets/)).toBeVisible();
    await user.click(
      within(dialog).getByRole("button", { name: "Deactivate team member" }),
    );
    expect(
      await screen.findByRole("button", { name: "Reactivate team member" }),
    ).toBeVisible();
    expect(screen.getByText("Inactive")).toBeVisible();
    // Neither says anything about somebody whose PIN no longer works.
    expect(screen.queryByText("Team member added")).toBeNull();
    expect(screen.queryByRole("button", { name: "Change PIN" })).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Reactivate team member" }),
    );
    await user.click(
      within(
        screen.getByRole("dialog", { name: "Reactivate Ana Lopez?" }),
      ).getByRole("button", { name: "Reactivate team member" }),
    );
    expect(await screen.findByText("Active")).toBeVisible();
    expect(calls).toEqual(["status ana DISABLED", "status ana ACTIVE"]);
  });

  it("gets another PIN", async () => {
    ana();
    const user = userEvent.setup();
    showPerson("ana");
    await user.click(await screen.findByRole("button", { name: "Change PIN" }));
    const dialog = screen.getByRole("dialog", {
      name: "Change Ana Lopez’s PIN",
    });
    const save = within(dialog).getByRole("button", { name: "Save PIN" });
    await user.type(within(dialog).getByLabelText("New PIN"), "12");
    await user.click(save);
    expect(within(dialog).getByText("Use 4 to 6 digits.")).toBeVisible();
    await user.type(within(dialog).getByLabelText("New PIN"), "34");
    refusal = "PIN_NOT_ACCEPTED";
    await user.click(save);
    expect(
      await within(dialog).findByText(/Choose a different one/),
    ).toBeVisible();
    refusal = undefined;
    await user.clear(within(dialog).getByLabelText("New PIN"));
    await user.type(within(dialog).getByLabelText("New PIN"), "925813");
    await user.click(save);
    expect(await screen.findByText(/PIN changed. Give Ana/)).toBeVisible();
    expect(calls).toEqual(["pin ana 1234", "pin ana 925813"]);
  });

  it("gets the number that payroll knows them by", async () => {
    ana();
    const user = userEvent.setup();
    showPerson("ana");
    const number = await screen.findByLabelText("Number");
    const save = screen.getByRole("button", { name: "Save number" });
    expect(save).toBeDisabled();
    refusal = "EMPLOYEE_NUMBER_TAKEN";
    await user.type(number, " 1042 ");
    await user.click(save);
    expect(await screen.findByText(/already in use/)).toBeVisible();
    refusal = undefined;
    await user.click(save);
    expect(await screen.findByText("Number saved.")).toBeVisible();
    await user.clear(number);
    await user.click(save);
    expect(await screen.findByText("Number removed.")).toBeVisible();
    expect(calls).toEqual(["number ana 1042", "number ana 1042", "number ana"]);
  });

  it("shows a manager an owner's number only to read", async () => {
    asManager();
    Object.assign(people[2], { employeeNumber: "7" });
    showPerson("olga");
    expect(
      await screen.findByText(/7 Only an owner can change this/),
    ).toBeVisible();
    expect(screen.queryByLabelText("Number")).toBeNull();
  });

  it("has their pay, and every change of it, for whoever sees pay", async () => {
    ana();
    let rates: Record<string, string>[] = [];
    server.use(
      http.get("*/api/v1/admin/users/ana/pay-rates", () =>
        HttpResponse.json({ mayChange: true, seesPay: false, rates }),
      ),
      http.post("*/api/v1/admin/users/ana/pay-rates", async ({ request }) => {
        const body = (await request.json()) as Record<string, string>;
        calls.push(`pay ${body.hourlyRate} from ${body.startsOn}`);
        if (refusal) return refuse(403, refusal);
        rates = [
          {
            id: "new",
            setByName: "Olga",
            setAt: "2026-12-20T18:00:00Z",
            ...body,
          },
        ];
        return HttpResponse.json({ mayChange: true, seesPay: false, rates });
      }),
      http.delete("*/api/v1/admin/users/ana/pay-rates/new", () => {
        calls.push("take back");
        rates = [
          { ...rates[0], endedByName: "Olga", endedAt: "2026-12-21T18:00:00Z" },
        ];
        return HttpResponse.json({ mayChange: true, seesPay: false, rates });
      }),
    );
    const user = userEvent.setup();
    const { unmount } = showPerson("ana");
    await screen.findByLabelText("Number");
    expect(screen.queryByRole("region", { name: "Pay" })).toBeNull();
    unmount();

    signedIn.profile = { id: "olga", roles: ["OWNER"], seesPay: true };
    showPerson("ana");
    await user.click(await screen.findByRole("button", { name: "Set pay" }));
    const dialog = screen.getByRole("dialog", { name: "Ana Lopez’s pay" });
    const save = within(dialog).getByRole("button", { name: "Save pay" });
    await user.click(save);
    expect(within(dialog).getByText(/Enter an hourly rate/)).toBeVisible();
    await user.type(within(dialog).getByLabelText("Hourly rate (USD)"), "16.5");
    const day = within(dialog).getByLabelText("Start date");
    await user.clear(day);
    await user.type(day, "2026-01-01");
    refusal = "PAY_NOT_ALLOWED";
    await user.click(save);
    expect(
      await within(dialog).findByText(/don’t have access to pay/),
    ).toBeVisible();
    refusal = undefined;
    await user.click(save);
    expect(await screen.findByText("Pay saved.")).toBeVisible();
    expect(screen.getByText(/an hour since/)).toHaveTextContent("$16.50");

    await user.click(screen.getByRole("button", { name: /^Remove ?\$16/ }));
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText(/Removed by Olga/)).toBeVisible();
    expect(screen.getByText("Not set")).toBeVisible();
    expect(calls).toEqual([
      "pay 16.50 from 2026-01-01",
      "pay 16.50 from 2026-01-01",
      "take back",
    ]);
  });

  it("lets only an owner allow a manager to see pay", async () => {
    let seesPay = false;
    server.use(
      http.get("*/api/v1/admin/users/mia/pay-rates", () =>
        HttpResponse.json({ mayChange: true, seesPay, rates: [] }),
      ),
      http.put("*/api/v1/admin/users/mia/pay-access", async ({ request }) => {
        ({ allowed: seesPay } = (await request.json()) as {
          allowed: boolean;
        });
        return new HttpResponse(null, { status: 204 });
      }),
    );
    signedIn.profile = { id: "olga", roles: ["OWNER"], seesPay: true };
    showPerson("mia");
    const allow = await screen.findByRole("switch", {
      name: "Can see pay",
    });
    await waitFor(() => expect(allow).toBeEnabled());
    expect(allow).not.toBeChecked();
    await userEvent.click(allow);
    await waitFor(() => expect(allow).toBeChecked());
    expect(seesPay).toBe(true);
  });

  it("gets an email later, and with it an invitation", async () => {
    ana();
    const user = userEvent.setup();
    showPerson("ana");
    await user.click(await screen.findByRole("button", { name: "Add email" }));
    const dialog = screen.getByRole("dialog", {
      name: "Add Ana Lopez’s email",
    });
    const send = within(dialog).getByRole("button", {
      name: "Send invitation",
    });
    await user.click(send);
    expect(within(dialog).getByText("Enter an email address.")).toBeVisible();
    await user.type(within(dialog).getByLabelText("Email"), "ana@example.test");
    refusal = "USER_ALREADY_EXISTS";
    await user.click(send);
    expect(
      await within(dialog).findByText(/already has an account/),
    ).toBeVisible();
    refusal = undefined;
    await user.click(send);
    expect(await screen.findByText(/Sent to ana@example.test/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add email" })).toBeNull();
  });

  it("keeps PINs of owners and other managers from a manager", async () => {
    asManager();
    people.push(person("max", "Max Manager", "MANAGER"));
    for (const [id, why] of [
      ["olga", "Owners set their own PIN."],
      ["max", "Only an owner can change a manager’s PIN."],
      ["mia", "Change your PIN in Settings > Security."],
    ]) {
      const view = showPerson(id);
      expect(await screen.findByText(why)).toBeVisible();
      expect(screen.queryByRole("button", { name: "Change PIN" })).toBeNull();
      view.unmount();
    }
  });
});

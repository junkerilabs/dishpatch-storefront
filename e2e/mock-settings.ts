// The Settings screen's part of the stand-in backend (DS-75): order emails,
// fees, plans, the team's names and the activity log. It follows the
// backend's controllers: managers and owners set order emails and read
// plans, and only an owner reads the fees and the activity log.

export type Call = {
  /** "GET /locations/…", without the /api/v1 in front. */
  route: string;
  method: string | undefined;
  body: string;
  /** The tenant's slug and the caller's role. */
  slug: string;
  role: string;
  search: URLSearchParams;
  header: (name: string) => string | undefined;
  send: (status: number, body?: object, headers?: object) => unknown;
  refuse: (status: number, code: string, errors?: object[]) => unknown;
};

type Emails = {
  orderConfirmed: boolean;
  orderReady: boolean;
  orderOutForDelivery: boolean;
  replyTo?: string;
  version: number;
};
const emails = new Map<string, Emails>();
const acknowledged = new Map<string, string>();
/** Each restaurant's own email account, without its password, and its version. */
const mailAccounts = new Map<string, { account: object; version: number }>();

type Person = {
  id: string;
  name: string;
  email?: string;
  employeeNumber?: string;
  roles: string[];
  status: "ACTIVE" | "DISABLED";
  emailVerified: boolean;
  invitedAt?: string;
  /** Still waiting to choose a password. */
  pending?: boolean;
  /** Chosen when accepting an invitation in a test. */
  password?: string;
  locationIds: string[];
};
const seedTeam = (slug: string): Person[] => {
  const person = (
    as: string,
    name: string,
    locationIds: string[],
    more: Partial<Person> = {},
  ): Person => ({
    id: `${slug}-${as}`,
    name,
    email: `${as.toLowerCase()}@${slug}.example`,
    roles: [as],
    status: "ACTIVE",
    emailVerified: true,
    locationIds,
    ...more,
  });
  return [
    person("OWNER", "Demo Owner", []),
    person("MANAGER", "Demo Manager", [uuid(9), uuid(10)]),
    person("STAFF", "Demo Staff", [uuid(9)]),
    person("STAFF", "Waiting Cook", [], {
      id: `${slug}-WAITING`,
      email: `cook@${slug}.example`,
      emailVerified: false,
      pending: true,
      invitedAt: "2026-12-20T18:00:00Z",
    }),
    // A guest's account is never part of the team.
    person("CUSTOMER", "A Guest", [], { id: `${slug}-GUEST` }),
  ];
};
const teams = new Map<string, Person[]>();
const teamOf = (slug: string) => {
  if (!teams.has(slug)) teams.set(slug, seedTeam(slug));
  return teams.get(slug) as Person[];
};
const shown = ({
  pending: _pending,
  password: _password,
  locationIds: _ids,
  ...person
}: Person) => person;

/**
 * How the team answers a sign-in: "REFUSED" for a disabled account, an
 * invitation still waiting or a wrong password, the role of someone who
 * accepted an invitation in this test, and nothing for anyone else.
 */
export function teamSignIn(slug: string, email: string, password: string) {
  const person = teamOf(slug).find((one) => one.email === email);
  if (!person) return undefined;
  if (person.pending || person.status === "DISABLED") return "REFUSED";
  if (person.password === undefined) return undefined;
  return person.password === password ? person.roles[0] : "REFUSED";
}

/**
 * An invited person chooses their password with the link's token. True when
 * the token was an invitation's.
 */
export function acceptInvitation(
  slug: string,
  token: string,
  password: string,
) {
  const person = teamOf(slug).find(
    (one) => one.pending && `invite-${one.id}` === token,
  );
  if (!person) return false;
  person.pending = false;
  person.emailVerified = true;
  person.password = password;
  return true;
}

/** The recovery codes left of each person who has a code app on. */
const codeApps = new Map<string, number>();
/** A picture of one white dot. The real one is the backend's own QR code. */
const noPicture =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

/** A person's own code app. Its app always shows 123456. */
function codeAppRoutes({ route, slug, role, body, send, refuse }: Call) {
  const [method, path] = route.split(" ");
  if (!path.startsWith("/me/authenticator")) return false;
  const who = `${slug}-${role}`;
  const recoveryCodes = Array.from(
    { length: 10 },
    (_, index) => `AAAA${index}-BBBB${index}`,
  );
  const sent = body ? JSON.parse(body) : {};
  if (method === "GET")
    send(200, {
      enabled: codeApps.has(who),
      required: false,
      recoveryCodesLeft: codeApps.get(who) ?? 0,
    });
  else if (path === "/me/authenticator") {
    if (sent.currentPassword !== "right")
      refuse(422, "CURRENT_PASSWORD_INCORRECT");
    else
      send(200, {
        secret: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
        otpauthUri: "otpauth://totp/Example",
        qrCode: noPicture,
      });
  } else if (sent.code !== "123456") refuse(422, "INVALID_SECOND_FACTOR_CODE");
  else if (path.endsWith("/removal")) {
    codeApps.delete(who);
    send(204);
  } else {
    codeApps.set(who, recoveryCodes.length);
    send(200, { recoveryCodes });
  }
  return true;
}

/** Each browser test starts from the same settings. */
export function resetSettings() {
  codeApps.clear();
  emails.clear();
  acknowledged.clear();
  mailAccounts.clear();
  teams.clear();
}

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;

const preview = (card: string, surcharge: string, keeps: string) => ({
  card,
  feePayer: "CUSTOMER_SERVICE_FEE_AND_SURCHARGE",
  serviceFee: "0.99",
  dishpatchFee: "0.99",
  creditCardSurcharge: surcharge,
  creditCardSurchargeRate: surcharge === "0.00" ? "0" : "0.03",
  customerPays: surcharge === "0.00" ? "44.29" : "45.49",
  estimatedProcessingFee: surcharge === "0.00" ? "1.58" : "1.62",
  restaurantKeeps: keeps,
});

const actions = [
  ["SIGN_IN_SUCCEEDED", "OWNER", "SUCCESS"],
  ["ORDER_EMAIL_SETTINGS_CHANGED", "MANAGER", "SUCCESS"],
  ["SIGN_IN_FAILED", "STAFF", "FAILURE"],
  ["LOCATION_FEE_PAYER_CHANGED", "OPERATOR", "SUCCESS"],
  ["ACCESS_DENIED", "STAFF", "DENIED"],
  ["A_NEW_KIND_OF_EVENT", "GONE", "SUCCESS"],
] as const;

/** The restaurant's own email account. Its server takes one password: "right". */
function mailAccountRoutes({
  route,
  slug,
  role,
  body,
  header,
  send,
  refuse,
}: Call) {
  const [method, path] = route.split(" ");
  if (!path.startsWith("/admin/mail-account")) return false;
  if (role !== "OWNER") {
    refuse(403, "FORBIDDEN");
    return true;
  }
  const saved = mailAccounts.get(slug);
  const answer = () => {
    const now = mailAccounts.get(slug);
    send(200, now?.account ?? { ownAccount: false }, {
      ETag: `"${now?.version ?? 0}"`,
    });
  };
  if (path === "/admin/mail-account/test-emails")
    saved ? send(204) : refuse(404, "NOT_FOUND");
  else if (method === "GET") answer();
  else if (method === "DELETE") {
    mailAccounts.delete(slug);
    send(204);
  } else if (header("if-match") !== `"${saved?.version ?? 0}"`)
    refuse(412, "PRECONDITION_FAILED");
  else {
    const { password, ...account } = JSON.parse(body);
    if (!password && !saved) refuse(422, "MAIL_PASSWORD_REQUIRED");
    else if (password && password !== "right")
      refuse(422, "MAIL_SIGN_IN_REFUSED");
    else {
      mailAccounts.set(slug, {
        account: { ...account, ownAccount: true, passwordSet: true },
        version: (saved?.version ?? 0) + 1,
      });
      answer();
    }
  }
  return true;
}

/** Answers a Settings call. False when the call is not one of these. */
export function settingsRoutes(call: Call): boolean {
  const { route, role, send } = call;
  const refuse = (status: number, code: string, errors?: object[]) => {
    call.refuse(status, code, errors);
    return true;
  };
  if (codeAppRoutes(call)) return true;
  if (mailAccountRoutes(call)) return true;
  const location = /^(GET|PUT|POST) \/locations\/([^/]+)\/(.+)$/.exec(route);

  if (location?.[3] === "email-settings") {
    if (role === "STAFF") return refuse(403, "FORBIDDEN");
    const id = location[2];
    const saved = emails.get(id) ?? {
      orderConfirmed: true,
      orderReady: true,
      orderOutForDelivery: false,
      version: 1,
    };
    emails.set(id, saved);
    if (location[1] === "PUT") {
      if (call.header("if-match") !== `"${saved.version}"`)
        return refuse(412, "PRECONDITION_FAILED");
      const sent = JSON.parse(call.body);
      // The backend sends no mail to an address on a made-up domain.
      if (String(sent.replyTo ?? "").endsWith("@nowhere.invalid"))
        return refuse(400, "VALIDATION_FAILED", [
          { field: "replyTo", message: "This address cannot get mail." },
        ]);
      Object.assign(saved, {
        orderConfirmed: sent.orderConfirmed,
        orderReady: sent.orderReady,
        orderOutForDelivery: sent.orderOutForDelivery,
        replyTo: sent.replyTo,
        version: saved.version + 1,
      });
    }
    const { version, ...body } = saved;
    send(200, body, { ETag: `"${version}"` });
    return true;
  }

  if (
    location?.[3] === "fees" ||
    location?.[3] === "fees/surcharge-acknowledgement"
  ) {
    if (role !== "OWNER") return refuse(403, "FORBIDDEN");
    const id = location[2];
    if (location[1] === "POST")
      acknowledged.set(id, acknowledged.get(id) ?? new Date().toISOString());
    // Riverside has the surcharge option, so the server's example is its own.
    const payer =
      id === uuid(10)
        ? "CUSTOMER_SERVICE_FEE_AND_SURCHARGE"
        : "CUSTOMER_PLATFORM_FEE";
    send(200, {
      feePayer: payer,
      effectiveFeePayer: payer,
      dishpatchFeeTiers: {
        locationOwn: false,
        tiers: [
          { foodSubtotalFrom: "0.00", dishpatchFee: "0.99" },
          { foodSubtotalFrom: "50.00", dishpatchFee: "1.49" },
        ],
      },
      surcharge: {
        allowedHere: true,
        creditCardRate: "0.03",
        ...(acknowledged.has(id)
          ? { acknowledgedAt: acknowledged.get(id) }
          : {}),
      },
      surchargeGap: [
        preview("CREDIT", "1.20", "42.68"),
        preview("DEBIT", "0.00", "41.72"),
      ],
    });
    return true;
  }

  if (route === "GET /admin/extras") {
    if (role !== "OWNER") return refuse(403, "FORBIDDEN");
    send(200, {
      content: [
        {
          extra: "CUSTOMER_APP",
          on: true,
          state: "CANCELED",
          daysLeft: 12,
          paidThrough: "2027-01-31T17:00:00Z",
          monthlyPrice: "149.00",
          setupFee: "199.00",
          currency: "USD",
        },
        {
          extra: "TILL",
          locationId: uuid(9),
          on: true,
          state: "FREE",
          monthlyPrice: "0.00",
          setupFee: "0.00",
          currency: "USD",
        },
      ],
      page: { size: 100, number: 0, totalElements: 2, totalPages: 1 },
    });
    return true;
  }

  if (route === "GET /admin/billing") {
    if (role === "STAFF") return refuse(403, "FORBIDDEN");
    send(200, {
      content: [
        {
          locationId: uuid(9),
          name: "Downtown",
          plan: "Standard",
          state: { state: "ACTIVE" },
        },
        {
          locationId: uuid(10),
          name: "Riverside",
          plan: "Standard",
          state: {
            state: "TRIAL_ENDING",
            daysLeft: 3,
            warning:
              "The trial ends in 3 days. After that, online ordering stops until a plan is chosen.",
          },
        },
      ],
      page: { size: 50, number: 0, totalElements: 2, totalPages: 1 },
    });
    return true;
  }

  const rank: Record<string, number> = { STAFF: 1, MANAGER: 2, OWNER: 3 };
  const team = teamOf(call.slug);
  const me = team.find((one) => one.id === `${call.slug}-${role}`);
  const sent = () => (call.body ? JSON.parse(call.body) : {});
  const activeOwners = () =>
    team.filter((one) => one.roles[0] === "OWNER" && one.status === "ACTIVE");

  if (route === "GET /admin/users") {
    if (role === "STAFF") return refuse(403, "FORBIDDEN");
    const invited = call.search.get("invited");
    const rows = team.filter(
      (one) =>
        // A manager never sees guests' accounts.
        (role === "OWNER" || one.roles[0] !== "CUSTOMER") &&
        (invited === null || String(Boolean(one.pending)) === invited),
    );
    send(200, {
      content: rows.map(shown),
      page: { size: 200, number: 0, totalElements: rows.length, totalPages: 1 },
    });
    return true;
  }
  if (route === "POST /admin/users/invitations") {
    if (role === "STAFF") return refuse(403, "FORBIDDEN");
    const { name, email, role: asked } = sent();
    if (rank[asked] > rank[role] || (role === "MANAGER" && asked !== "STAFF"))
      return refuse(403, "ROLE_CHANGE_NOT_ALLOWED");
    if (team.some((one) => one.email === email))
      return refuse(409, "USER_ALREADY_EXISTS");
    const person: Person = {
      id: `${call.slug}-INVITED-${team.length}`,
      name,
      email,
      roles: [asked],
      status: "ACTIVE",
      emailVerified: false,
      pending: true,
      invitedAt: new Date().toISOString(),
      locationIds: [],
    };
    team.push(person);
    send(201, shown(person));
    return true;
  }
  if (route === "POST /admin/users") {
    if (role === "STAFF") return refuse(403, "FORBIDDEN");
    const { name, pin, locationId } = sent();
    if (pin === "1234") return refuse(422, "PIN_NOT_ACCEPTED");
    const person: Person = {
      id: `${call.slug}-EMPLOYEE-${team.length}`,
      name,
      roles: ["STAFF"],
      status: "ACTIVE",
      emailVerified: false,
      locationIds: [locationId],
    };
    team.push(person);
    send(201, shown(person));
    return true;
  }
  const own = /^PUT \/admin\/users\/([^/]+)\/(pin|email|employee-number)$/.exec(
    route,
  );
  if (own) {
    const person = team.find((one) => one.id === own[1]);
    if (!person) return refuse(404, "NOT_FOUND");
    if (role !== "OWNER" && rank[person.roles[0]] >= rank[role])
      return refuse(403, "ROLE_CHANGE_NOT_ALLOWED");
    if (own[2] === "employee-number") {
      const { employeeNumber } = sent();
      if (
        team.some(
          (one) =>
            one !== person &&
            one.employeeNumber &&
            one.employeeNumber === employeeNumber,
        )
      )
        return refuse(409, "EMPLOYEE_NUMBER_TAKEN");
      person.employeeNumber = employeeNumber;
      send(200, shown(person));
      return true;
    }
    if (person.roles[0] === "OWNER")
      return refuse(403, "ROLE_CHANGE_NOT_ALLOWED");
    if (own[2] === "pin") {
      if (sent().pin === "1234") return refuse(422, "PIN_NOT_ACCEPTED");
      send(204);
      return true;
    }
    if (team.some((one) => one.email === sent().email))
      return refuse(409, "USER_ALREADY_EXISTS");
    person.email = sent().email;
    person.pending = true;
    person.invitedAt = new Date().toISOString();
    send(200, shown(person));
    return true;
  }
  const user = /^PUT \/admin\/users\/([^/]+)\/(role|status)$/.exec(route);
  if (user) {
    if (role === "STAFF") return refuse(403, "FORBIDDEN");
    const person = team.find((one) => one.id === user[1]);
    if (!person || !me) return refuse(404, "NOT_FOUND");
    const theirs = person.roles[0];
    if (person.id === me.id || rank[theirs] > rank[role])
      return refuse(403, "ROLE_CHANGE_NOT_ALLOWED");
    if (user[2] === "role") {
      const asked = sent().role;
      if (role === "MANAGER" && asked !== "STAFF")
        return refuse(403, "ROLE_CHANGE_NOT_ALLOWED");
      if (!person.emailVerified && !person.pending)
        return refuse(409, "STAFF_EMAIL_NOT_VERIFIED");
      if (theirs === "OWNER" && asked !== "OWNER" && activeOwners().length < 2)
        return refuse(409, "LAST_OWNER");
      person.roles = [asked];
    } else {
      const asked = sent().status;
      if (
        asked === "DISABLED" &&
        theirs === "OWNER" &&
        activeOwners().length < 2
      )
        return refuse(409, "LAST_OWNER");
      if (asked === "ACTIVE" && theirs === "MANAGER" && role !== "OWNER")
        return refuse(403, "ROLE_CHANGE_NOT_ALLOWED");
      person.status = asked;
    }
    send(200, shown(person));
    return true;
  }
  if (/^DELETE \/admin\/users\/[^/]+\/authenticator$/.test(route))
    return refuse(409, "SECOND_FACTOR_NOT_SET_UP");
  const theirPlaces = /^GET \/users\/([^/]+)\/locations$/.exec(route);
  if (theirPlaces) {
    if (role !== "OWNER") return refuse(403, "FORBIDDEN");
    const person = team.find((one) => one.id === theirPlaces[1]);
    if (!person) return refuse(404, "NOT_FOUND");
    send(200, { locationIds: person.locationIds });
    return true;
  }
  const place = /^(PUT|DELETE) \/locations\/([^/]+)\/staff\/([^/]+)$/.exec(
    route,
  );
  if (place) {
    if (role !== "OWNER") return refuse(403, "FORBIDDEN");
    const person = team.find((one) => one.id === place[3]);
    if (!person) return refuse(404, "NOT_FOUND");
    person.locationIds = person.locationIds.filter((id) => id !== place[2]);
    if (place[1] === "PUT") person.locationIds.push(place[2]);
    send(204);
    return true;
  }

  if (route === "GET /audit-events") {
    if (role !== "OWNER") return refuse(403, "FORBIDDEN");
    const total = 53;
    const size = Number(call.search.get("size") ?? 20);
    const page = Number(call.search.get("page") ?? 0);
    const all = Array.from({ length: total }, (_, index) => {
      const [action, by, outcome] = actions[index % actions.length];
      return {
        id: uuid(9000 + index),
        action,
        outcome,
        actorType: by === "OPERATOR" ? "OPERATOR" : "USER",
        actorId: by === "OPERATOR" ? uuid(8000) : `${call.slug}-${by}`,
        occurredAt: new Date(
          Date.parse("2026-12-20T18:00:00Z") - index * 3_600_000,
        ).toISOString(),
      };
    });
    send(200, {
      content: all.slice(page * size, page * size + size),
      page: {
        size,
        number: page,
        totalElements: total,
        totalPages: Math.ceil(total / size),
      },
    });
    return true;
  }
  return false;
}

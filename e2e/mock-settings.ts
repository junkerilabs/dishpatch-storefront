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

/** Each browser test starts from the same settings. */
export function resetSettings() {
  emails.clear();
  acknowledged.clear();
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

/** Answers a Settings call. False when the call is not one of these. */
export function settingsRoutes(call: Call): boolean {
  const { route, role, send } = call;
  const refuse = (status: number, code: string, errors?: object[]) => {
    call.refuse(status, code, errors);
    return true;
  };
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
    send(200, {
      feePayer: "CUSTOMER_PLATFORM_FEE",
      effectiveFeePayer: "CUSTOMER_PLATFORM_FEE",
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

  if (route === "GET /admin/users") {
    if (role === "STAFF") return refuse(403, "FORBIDDEN");
    const person = (as: string, name: string) => ({
      id: `${call.slug}-${as}`,
      name,
      email: `${as.toLowerCase()}@${call.slug}.example`,
      roles: [as],
      status: "ACTIVE",
      emailVerified: true,
    });
    send(200, {
      content: [
        person("OWNER", "Demo Owner"),
        person("MANAGER", "Demo Manager"),
        person("STAFF", "Demo Staff"),
      ],
      page: { size: 200, number: 0, totalElements: 3, totalPages: 1 },
    });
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

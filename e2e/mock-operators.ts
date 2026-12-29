// An operator working inside a restaurant from the console, as the backend
// has it (KAN-349 to KAN-356): a one-time code opens the admin, the token
// counts as the owner's on the endpoints operators may call, and a refund,
// an order status change, an archive or a delete needs a code entered just
// now and a reason.

type Visit = {
  slug: string;
  name: string;
  role: string;
  expiresAt: number;
  /** An authenticator code was entered just now. */
  fresh: boolean;
  over: boolean;
};

const codes = new Map<string, Visit>();
const tokens = new Map<string, Visit>();
let made = 0;
/** What the backend was sent, for the tests to read. */
let seen = newSeen();
function newSeen() {
  return {
    /** Whether the call that trades the code carried an Authorization header. */
    takeOverAuthorization: [] as boolean[],
    /** Each guarded change that went through, with its reason as it was read. */
    changes: [] as { change: string; reason: string }[],
    /** Each call an operator's role does not cover. */
    refused: [] as string[],
    left: 0,
  };
}

export function resetOperators() {
  codes.clear();
  tokens.clear();
  seen = newSeen();
}

const one = "[^/]+";
const guarded = [
  `POST /orders/${one}/refunds`,
  `PATCH /orders/${one}/status`,
  `DELETE /admin/customer-accounts/${one}`,
  `DELETE /admin/locations/${one}/announcements/${one}`,
  `DELETE /admin/locations/${one}/delivery-zones/${one}`,
  `DELETE /admin/locations/${one}/reservation-blocks/${one}`,
  `DELETE /locations/${one}/reviews/${one}`,
  `DELETE /locations/${one}/printers/${one}`,
  `POST /locations/${one}/printers/${one}/broker-login`,
  `POST /admin/locations/${one}/payments/onboarding`,
  `POST /coupons/${one}/archive`,
  `POST /menu/categories/${one}/archive`,
  `POST /menu/items/${one}/archive`,
  `POST /menu/modifier-groups/${one}/archive`,
  `POST /menu/modifier-groups/${one}/choices/${one}/archive`,
].map((route) => new RegExp(`^${route}$`));

/**
 * What a support operator may call besides their own endpoints: the
 * backend's `INSIDE_AS_SUPPORT` list, with the printers of KAN-408.
 */
const support = [
  "GET /admin/locations",
  `GET /admin/locations/${one}`,
  "GET /admin/customers",
  `GET /admin/customers/${one}`,
  "GET /menu/(categories|items|modifier-groups)",
  `GET /menu/(items|modifier-groups)/${one}/locations`,
  "GET /orders",
  "GET /orders/(upcoming|status-counts)",
  "GET /orders/[0-9a-fA-F-]+(/(fee-split|refunds|disputes|events))?",
  "GET /refunds",
  `GET /locations/${one}/(disputes|order-events)`,
  `GET /admin/locations/${one}/payments/account`,
  `POST /orders/${one}/receipt-emails`,
  `(GET|PUT) /locations/${one}/printer-settings`,
  `(GET|POST) /locations/${one}/printers`,
  `(GET|DELETE) /locations/${one}/printers/${one}`,
  `POST /locations/${one}/printers/${one}/(claim|claim-code|test-print|broker-login)`,
].map((route) => new RegExp(`^${route}$`));
/** What a billing operator may call besides that. */
const billing = [
  `POST /orders/${one}/refunds(/quote)?`,
  `PATCH /orders/${one}/status`,
  `GET /admin/locations/${one}/payments/(overview|payouts)`,
  `GET /admin/locations/${one}/payments/payouts/${one}`,
].map((route) => new RegExp(`^${route}$`));
const covers = (role: string, route: string) =>
  role === "ADMIN"
    ? !closed.some((rule) => rule.test(route))
    : support.some((rule) => rule.test(route)) ||
      (role === "BILLING" && billing.some((rule) => rule.test(route)));

/** Left out for every operator, whatever their role. */
const closed = [
  /^\w+ \/me(\/|$)/,
  /^\w+ \/audit-events/,
  /^\w+ \/admin\/users/,
  /^\w+ \/admin\/sign-in-settings/,
  // Connecting an account the restaurant already has is the owner's.
  /^\w+ \/admin\/locations\/[^/]+\/payments\/connect-existing/,
  /^\w+ \/admin\/customers\/export/,
  /^POST \/admin\/locations$/,
];

type Send = (status: number, data?: object, headers?: object) => unknown;

/** Not in the contract: what a test sets up and reads back. */
export function operatorTestRoutes(route: string, body: string, send: Send) {
  if (route === "POST /test/operator-code") {
    const asked = body ? JSON.parse(body) : {};
    const code = `handover-${++made}`;
    codes.set(code, {
      slug: asked.slug ?? "demo",
      name: asked.name ?? "Asha Karki",
      role: asked.role ?? "ADMIN",
      expiresAt: Date.now() + (asked.seconds ?? 3600) * 1000,
      fresh: false,
      over: false,
    });
    return send(200, { code });
  }
  // The operator left in the console, or was signed out there.
  if (route === "POST /test/operator-end") {
    for (const visit of tokens.values()) visit.over = true;
    return send(204);
  }
  // Five minutes passed since the last authenticator code.
  if (route === "POST /test/operator-code-stale") {
    for (const visit of tokens.values()) visit.fresh = false;
    return send(204);
  }
  if (route === "GET /test/operator-seen") return send(200, seen);
  return undefined;
}

export function operatorRoutes({
  route,
  slug,
  body,
  header,
  csrfOk,
  send,
  refuse,
  grant,
  revoke,
}: {
  route: string;
  slug: string;
  body: string;
  header: (name: string) => string | undefined;
  csrfOk: boolean;
  send: Send;
  refuse: (status: number, code: string) => unknown;
  /** Lets a token through the restaurant's own endpoints, as its owner. */
  grant: (token: string, slug: string) => void;
  revoke: (token: string) => void;
}) {
  const noStore = { "Cache-Control": "no-store" };
  const issue = (visit: Visit) => {
    const token = `operator-token-${++made}`;
    tokens.set(token, visit);
    grant(token, visit.slug);
    return send(
      200,
      {
        accessToken: token,
        tokenType: "Bearer",
        expiresAt: new Date(visit.expiresAt).toISOString(),
      },
      noStore,
    );
  };

  if (route === "POST /auth/operator-access") {
    if (!csrfOk) return refuse(403, "FORBIDDEN");
    seen.takeOverAuthorization.push(header("authorization") !== undefined);
    const { code } = JSON.parse(body);
    const visit = codes.get(code);
    // A code works once, at the restaurant it was made for.
    codes.delete(code);
    if (!visit || visit.slug !== slug || visit.over)
      return refuse(422, "INVALID_HANDOVER_CODE");
    return issue(visit);
  }

  const token = header("authorization")?.replace("Bearer ", "") ?? "";
  const visit = tokens.get(token);
  if (!visit) return undefined;
  if (visit.over || visit.expiresAt <= Date.now()) {
    tokens.delete(token);
    revoke(token);
    return refuse(401, "OPERATOR_ACCESS_ENDED");
  }
  if (visit.slug !== slug) return refuse(403, "TENANT_MISMATCH");

  if (route === "GET /operator-access")
    return send(200, {
      operatorName: visit.name,
      role: visit.role,
      expiresAt: new Date(visit.expiresAt).toISOString(),
    });
  if (route === "DELETE /operator-access") {
    visit.over = true;
    seen.left += 1;
    return send(204);
  }
  if (route === "POST /operator-access/step-up") {
    // The operator's app shows 123456.
    if (JSON.parse(body).code !== "123456")
      return refuse(422, "INVALID_SECOND_FACTOR_CODE");
    visit.fresh = true;
    // The new token replaces the earlier one.
    tokens.delete(token);
    revoke(token);
    return issue(visit);
  }
  if (!covers(visit.role, route)) {
    seen.refused.push(route);
    return refuse(403, "FORBIDDEN");
  }
  if (guarded.some((rule) => rule.test(route))) {
    if (!visit.fresh) return refuse(403, "STEP_UP_REQUIRED");
    const reason = header("x-operator-reason");
    if (!reason) return refuse(400, "OPERATOR_REASON_REQUIRED");
    seen.changes.push({ change: route, reason: decodeURIComponent(reason) });
  }
  // Everything else is answered as for the owner.
  return undefined;
}

/**
 * Not in the contract: a stand-in for the operator console, at this
 * server's origin. Its button opens a restaurant's admin in a new window
 * and answers the admin's "ready" with a code, as the console does.
 *
 * `?admin=` is the admin's origin. `?code=` sends that code and no new one.
 * `?blind=1` does not wait to be asked: it sends codes at the window for a
 * few seconds, as a page that is not the console might.
 */
export const consolePage = `<!doctype html>
<html lang="en">
<title>Console stand-in</title>
<button id="open">Open admin</button>
<p id="said">waiting</p>
<script>
  const asked = new URLSearchParams(location.search);
  const admin = asked.get("admin");
  const said = document.getElementById("said");
  let opened;
  async function sendCode() {
    const made = asked.get("code") ?? (await (await fetch("/test/operator-code", {
      method: "POST",
      body: JSON.stringify({
        role: asked.get("role") ?? undefined,
        seconds: asked.get("seconds") ? Number(asked.get("seconds")) : undefined,
      }),
    })).json()).code;
    opened.postMessage({ type: "dishpatch:operator-access:code", code: made }, admin);
    said.textContent = "sent";
  }
  addEventListener("message", (event) => {
    if (event.origin !== admin || event.source !== opened) return;
    if (event.data?.type !== "dishpatch:operator-access:ready") return;
    said.textContent = "asked";
    void sendCode();
  });
  document.getElementById("open").addEventListener("click", () => {
    opened = window.open(admin + (asked.get("path") ?? "/admin/operator-access"));
    if (!asked.get("blind")) return;
    let times = 0;
    const again = setInterval(() => {
      void sendCode();
      if (++times === 20) clearInterval(again);
    }, 250);
  });
</script>
</html>`;

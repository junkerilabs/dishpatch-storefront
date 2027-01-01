// Chat apps that read a restaurant, in the stand-in backend (KAN-400). It
// follows the backend's ProgramAccessController: managers and owners approve
// a chat app for themselves, an owner sees everyone's and has the switch.
import type { Call } from "./mock-settings";

type Connection = {
  id: string;
  programName: string;
  userId: string;
  userName: string;
  approvedAt: string;
  lastUsedAt?: string;
};

const allowed = new Set<string>();
const connections = new Map<string, Connection[]>();
let made = 0;

export function resetChatAgents() {
  allowed.clear();
  connections.clear();
  made = 0;
}

/** The chat app's request in the approval page's query, when it is whole. */
function requestIn(body: string) {
  const query = new URLSearchParams(JSON.parse(body).query);
  const back = query.get("redirect_uri");
  const program = query.get("client_id");
  if (!back || !program || query.get("response_type") !== "code")
    return undefined;
  const answer = (more: Record<string, string>) => {
    const to = new URL(back);
    for (const [name, value] of Object.entries(more))
      to.searchParams.set(name, value);
    to.searchParams.set("state", query.get("state") ?? "");
    return { redirectTo: to.href };
  };
  return { program, returnsTo: new URL(back).hostname, answer };
}

/** Answers a call about chat apps. False when the call is not one of these. */
export function chatAgentRoutes(call: Call): boolean {
  const { route, slug, role, body } = call;
  const [method, path] = route.split(" ");
  if (!path.startsWith("/admin/program-")) return false;
  const send = (status: number, answer?: object) => {
    call.send(status, answer);
    return true;
  };
  const refuse = (status: number, code: string) => {
    call.refuse(status, code);
    return true;
  };
  if (role === "STAFF") return refuse(403, "FORBIDDEN");

  if (path === "/admin/program-access-settings") {
    if (method === "PUT") {
      if (role !== "OWNER") return refuse(403, "FORBIDDEN");
      if (JSON.parse(body).allowed) allowed.add(slug);
      else {
        allowed.delete(slug);
        connections.delete(slug);
      }
    }
    return send(200, {
      available: true,
      allowed: allowed.has(slug),
      address: "https://api.example.com/mcp",
    });
  }

  const all = connections.get(slug) ?? [];
  const mine = all.filter((one) => role === "OWNER" || one.userId === role);
  if (route === "GET /admin/program-connections")
    return send(200, {
      content: mine,
      page: {
        number: 0,
        size: 50,
        totalElements: mine.length,
        totalPages: 1,
      },
    });
  if (method === "DELETE") {
    const found = mine.find((one) => path.endsWith(`/${one.id}`));
    if (!found) return refuse(404, "NOT_FOUND");
    connections.set(
      slug,
      all.filter((one) => one !== found),
    );
    return send(204);
  }

  if (!allowed.has(slug)) return refuse(409, "PROGRAM_ACCESS_OFF");
  const asked = requestIn(body);
  if (!asked) return refuse(422, "INVALID_PROGRAM_REQUEST");
  if (path.endsWith("/review"))
    return send(200, {
      programName: asked.program,
      returnsTo: asked.returnsTo,
      permissions: [
        {
          scope: "restaurant:read",
          description: "Read the restaurant’s orders, sales and menu",
        },
      ],
    });
  if (path.endsWith("/refusal"))
    return send(200, asked.answer({ error: "access_denied" }));
  made += 1;
  connections.set(slug, [
    {
      id: `00000000-0000-4000-8000-${`${9000 + made}`.padStart(12, "0")}`,
      programName: asked.program,
      userId: role,
      userName: role === "OWNER" ? "Demo Owner" : "Demo Manager",
      approvedAt: new Date().toISOString(),
    },
    ...all,
  ]);
  return send(200, asked.answer({ code: "one-time-code" }));
}

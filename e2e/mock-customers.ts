// The Customers screen's part of the stand-in backend (DS-63). It follows the
// backend's controller: owners see everyone with full contact details and may
// export; managers see masked emails and phones, no address, and find a guest
// only by a whole email or a full phone number.
import type { Call } from "./mock-settings";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;
const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();

type Guest = {
  id: string;
  userId?: string;
  name: string;
  email: string;
  phone: string;
  orders: number;
  spent: string;
  firstOrderAt: string;
  lastOrderAt: string;
  loyalty?: { points: number; tier?: string };
  groups: string[];
};
const guests: Guest[] = [
  {
    id: uuid(901),
    userId: uuid(951),
    name: "Noor Aziz",
    email: "noor@example.test",
    phone: "+12175550164",
    orders: 14,
    spent: "486.20",
    firstOrderAt: daysAgo(280),
    lastOrderAt: daysAgo(0),
    loyalty: { points: 310, tier: "Gold" },
    groups: ["MEMBERS", "REGULARS"],
  },
  {
    id: uuid(902),
    userId: uuid(952),
    name: "Priya Shah",
    email: "priya@example.test",
    phone: "+12175550111",
    orders: 1,
    spent: "40.84",
    firstOrderAt: daysAgo(1),
    lastOrderAt: daysAgo(1),
    loyalty: { points: 0 },
    groups: ["MEMBERS", "NEW_THIS_MONTH"],
  },
  {
    id: uuid(903),
    name: "Sam Kim",
    email: "sam@example.test",
    phone: "+12175550122",
    orders: 2,
    spent: "51.30",
    firstOrderAt: daysAgo(200),
    lastOrderAt: daysAgo(90),
    groups: ["NOT_SEEN_LATELY"],
  },
];
const disabled = new Set<string>();

/** Each browser test starts from the same guests. */
export function resetCustomers() {
  disabled.clear();
}

const masked = (guest: Guest) => ({
  ...guest,
  email: `${guest.email[0]}***@${guest.email.split("@")[1]}`,
  phone: `***${guest.phone.slice(-4)}`,
});
const shown = ({ groups: _groups, ...guest }: Guest) => guest;

/** Answers the customers' requests. True when the request was one of them. */
export function customerRoutes(call: Call): boolean {
  const { route, role, search, send, refuse } = call;
  const path = route.split(" ")[1] ?? "";
  if (path.startsWith("/admin/users/")) {
    const [, , , userId, action] = path.split("/");
    if (!guests.some((guest) => guest.userId === userId)) return false;
    if (role === "STAFF") {
      refuse(403, "FORBIDDEN");
      return true;
    }
    if (call.method === "PUT" && action === "status") {
      if (JSON.parse(call.body).status === "DISABLED") disabled.add(userId);
      else disabled.delete(userId);
    }
    send(200, {
      id: userId,
      status: disabled.has(userId) ? "DISABLED" : "ACTIVE",
    });
    return true;
  }
  if (!path.startsWith("/admin/customers")) return false;
  if (role === "STAFF") {
    refuse(403, "FORBIDDEN");
    return true;
  }
  const owner = role === "OWNER";
  const group = search.get("segment") ?? "ALL";
  const text = (search.get("search") ?? "").toLowerCase();
  const found = guests
    .filter((guest) => group === "ALL" || guest.groups.includes(group))
    .filter((guest) =>
      !text
        ? true
        : owner
          ? [guest.name, guest.email, guest.phone].some((value) =>
              value.toLowerCase().includes(text),
            )
          : guest.email === text || guest.phone.endsWith(text.slice(-10)),
    )
    .sort((a, b) =>
      search.get("sort") === "SPENT"
        ? Number(b.spent) - Number(a.spent)
        : search.get("sort") === "ORDERS"
          ? b.orders - a.orders
          : b.lastOrderAt.localeCompare(a.lastOrderAt),
    );
  if (path === "/admin/customers/export") {
    if (!owner) {
      refuse(403, "FORBIDDEN");
      return true;
    }
    // The real answer is a CSV file; the stand-in sends an empty one.
    send(200, undefined, { "Content-Type": "text/csv" });
    return true;
  }
  if (path === "/admin/customers") {
    const count = (name: string) =>
      guests.filter((guest) => guest.groups.includes(name)).length;
    send(200, {
      currency: "USD",
      page: Number(search.get("page") ?? 0),
      size: Number(search.get("size") ?? 25),
      counts: {
        all: guests.length,
        members: count("MEMBERS"),
        newThisMonth: count("NEW_THIS_MONTH"),
        regulars: count("REGULARS"),
        notSeenLately: count("NOT_SEEN_LATELY"),
      },
      customers: found.map((guest) => shown(owner ? guest : masked(guest))),
    });
    return true;
  }
  const guest = guests.find((one) => `/admin/customers/${one.id}` === path);
  if (!guest) {
    refuse(404, "NOT_FOUND");
    return true;
  }
  send(200, {
    currency: "USD",
    averageOrder: (Number(guest.spent) / guest.orders).toFixed(2),
    customer: shown(owner ? guest : masked(guest)),
    ...(owner
      ? { address: { line1: "22 Birch Lane", line2: "Unit 3", city: "Urbana" } }
      : {}),
    favorites:
      guest.orders > 2
        ? [
            { menuItemId: uuid(101), name: "Chicken momo", ordered: 9 },
            { menuItemId: uuid(102), name: "Masala chiya", ordered: 4 },
          ]
        : [],
    recentOrders: [
      {
        id: uuid(500),
        orderNumber: "A-200",
        placedAt: guest.lastOrderAt,
        fulfillment: "PICKUP",
        status: "PICKED_UP",
        total: "13.50",
        currency: "USD",
      },
    ],
  });
  return true;
}

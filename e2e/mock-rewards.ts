// The rewards program's part of the stand-in backend (DS-61). It follows the
// backend's controllers: managers read, owners write, a change names the
// version it read in If-Match, a reward can be archived and brought back and
// a tier can only be archived.
import type { Call } from "./mock-settings";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;

type Program = {
  enabled: boolean;
  pointsPerDollar: string;
  signupBonus: number;
  pointsDiscountEnabled: boolean;
  redeemPoints: number;
  redeemValue: string;
  minRedeemPoints: number;
  maxRedeemPercent: number;
  expiryEnabled: boolean;
  expiryMonths: number;
  tiersEnabled: boolean;
  tierWindowMonths: number;
  locationIds: string[];
  version: number;
};
type Reward = {
  id: string;
  name: string;
  type: string;
  pointsCost: number;
  active: boolean;
  version: number;
  redemptionCount: number;
  archivedAt?: string;
  minTierId?: string;
  [field: string]: unknown;
};
type Tier = {
  id: string;
  name: string;
  minPoints: number;
  earnMultiplier: string;
  benefits?: string;
  active: boolean;
  memberCount: number;
  version: number;
  archivedAt?: string;
};
type Shop = { program: Program; rewards: Reward[]; tiers: Tier[] };

/** What a member with 175 points is told about each reward to begin with. */
const told: Record<string, object> = {
  [uuid(811)]: { unlocked: true, pointsNeeded: 0 },
  [uuid(812)]: {
    unlocked: false,
    reason: "NOT_ENOUGH_POINTS",
    pointsNeeded: 25,
  },
  [uuid(813)]: {
    unlocked: false,
    reason: "TIER_REQUIRED",
    minTierName: "Gold",
  },
};

// Lotus runs a program; every other restaurant has the unsaved defaults.
const start = (slug: string): Shop => ({
  program: {
    enabled: slug === "lotus",
    pointsPerDollar: slug === "lotus" ? "2.00" : "1.00",
    signupBonus: 0,
    pointsDiscountEnabled: true,
    redeemPoints: slug === "lotus" ? 200 : 100,
    redeemValue: slug === "lotus" ? "10.00" : "5.00",
    minRedeemPoints: slug === "lotus" ? 200 : 100,
    maxRedeemPercent: 50,
    expiryEnabled: false,
    expiryMonths: 12,
    tiersEnabled: slug === "lotus",
    tierWindowMonths: 12,
    locationIds: [],
    version: slug === "lotus" ? 3 : 0,
  },
  rewards:
    slug === "lotus"
      ? [
          {
            id: uuid(811),
            name: "Free masala chiya",
            type: "FREE_ITEM",
            pointsCost: 100,
            active: true,
            version: 0,
            redemptionCount: 212,
            status: "ACTIVE",
          },
          {
            id: uuid(812),
            name: "$10 off",
            type: "AMOUNT_OFF",
            amountOff: "10.00",
            pointsCost: 200,
            active: true,
            version: 0,
            redemptionCount: 87,
          },
          {
            id: uuid(813),
            name: "Chef's table",
            description: "A tasting plate, for Gold members.",
            type: "PERCENT_OFF",
            percentOff: 20,
            pointsCost: 150,
            minTierId: uuid(822),
            active: true,
            version: 0,
            redemptionCount: 9,
          },
        ]
      : [],
  tiers:
    slug === "lotus"
      ? [
          {
            id: uuid(821),
            name: "Silver",
            minPoints: 100,
            earnMultiplier: "1.00",
            active: true,
            memberCount: 412,
            version: 0,
          },
          {
            id: uuid(822),
            name: "Gold",
            minPoints: 200,
            earnMultiplier: "1.50",
            benefits: "Free delivery on every order",
            active: true,
            memberCount: 58,
            version: 0,
          },
        ]
      : [],
});

const shops = new Map<string, Shop>();
let made = 0;
const shop = (slug: string) => {
  const found = shops.get(slug) ?? start(slug);
  shops.set(slug, found);
  return found;
};

/** Each browser test starts from the same program. */
export function resetRewards() {
  shops.clear();
  made = 0;
  desks.clear();
}

/** What a guest reads at `GET /loyalty/program`. */
export function guestProgram(slug: string) {
  const { program } = shop(slug);
  return {
    enabled: program.enabled,
    pointsPerDollar: program.pointsPerDollar,
    pointsDiscountEnabled: program.pointsDiscountEnabled,
    redeemPoints: program.redeemPoints,
    redeemValue: program.redeemValue,
    locationIds: program.locationIds,
  };
}

/**
 * What a balance can take off an order now, as the backend works it out
 * (KAN-342): whole blocks only, nothing below the fewest points one order
 * may use, and absent when paying with points is off.
 */
export function usableValue(slug: string, balance: number) {
  const { program } = shop(slug);
  if (!program.pointsDiscountEnabled || program.redeemPoints <= 0)
    return undefined;
  if (balance < Math.max(program.minRedeemPoints, program.redeemPoints))
    return "0.00";
  return (
    Math.floor(balance / program.redeemPoints) * Number(program.redeemValue)
  ).toFixed(2);
}

/** The rewards a member with this balance can see. */
export function guestRewards(slug: string, balance: number) {
  const { rewards, tiers } = shop(slug);
  return rewards
    .filter((reward) => !reward.archivedAt && reward.active)
    .map(({ version: _v, redemptionCount: _c, active: _a, ...reward }) => ({
      ...reward,
      ...(told[reward.id] ??
        (reward.minTierId
          ? {
              unlocked: false,
              reason: "TIER_REQUIRED",
              minTierName: tiers.find(({ id }) => id === reward.minTierId)
                ?.name,
            }
          : balance >= reward.pointsCost
            ? { unlocked: true, pointsNeeded: 0 }
            : {
                unlocked: false,
                reason: "NOT_ENOUGH_POINTS",
                pointsNeeded: reward.pointsCost - balance,
              })),
    }));
}

const statusOf = (reward: Reward) =>
  reward.archivedAt ? "ARCHIVED" : reward.active ? "ACTIVE" : "PAUSED";

/** Answers the rewards program's requests. True when it was one of them. */
export function rewardRoutes(call: Call): boolean {
  const { route, role, search, send, refuse, method } = call;
  const path = route.split(" ")[1] ?? "";
  const [, area, kind, id, action] = path.split("/");
  if (area === "loyalty" && memberRoutes(call)) return true;
  if (
    area !== "loyalty" ||
    !["settings", "stats", "rewards", "tiers"].includes(kind ?? "")
  )
    return false;
  if (role === "STAFF" || (method !== "GET" && role !== "OWNER")) {
    refuse(403, "FORBIDDEN");
    return true;
  }
  const { program, rewards, tiers } = shop(call.slug);
  const tag = (version: number) => ({ ETag: `"${version}"` });
  const stale = (version: number) => {
    if (call.header("if-match") === `"${version}"`) return false;
    refuse(412, "PRECONDITION_FAILED");
    return true;
  };
  const body = () => JSON.parse(call.body || "{}");

  if (kind === "settings") {
    if (method === "PUT") {
      if (stale(program.version)) return true;
      Object.assign(program, body(), { version: program.version + 1 });
    }
    send(200, program, tag(program.version));
    return true;
  }
  if (kind === "stats") {
    const on = program.enabled;
    send(200, {
      from: search.get("from"),
      to: search.get("to"),
      timeZone: search.get("timeZone"),
      issued: on ? 18_420 : 0,
      redeemed: on ? 6_200 : 0,
      activeMembers: on ? 318 : 0,
      membersWithPoints: on ? 1_052 : 0,
      outstandingPoints: on ? 96_400 : 0,
      outstandingValue: on ? "4820.00" : "0.00",
      tiers: tiers.map((tier) => ({
        tierId: tier.id,
        members: tier.memberCount,
      })),
      topRewards: [],
    });
    return true;
  }
  if (kind === "rewards") {
    const shown = (reward: Reward) => ({ ...reward, status: statusOf(reward) });
    if (!id) {
      if (method === "POST") {
        made += 1;
        const reward: Reward = {
          ...body(),
          id: uuid(830 + made),
          version: 0,
          redemptionCount: 0,
        };
        rewards.push(reward);
        send(201, shown(reward), tag(0));
        return true;
      }
      const archived = search.getAll("status").includes("ARCHIVED");
      const content = rewards
        .filter((reward) => Boolean(reward.archivedAt) === archived)
        .map(shown);
      send(200, {
        content,
        page: {
          number: 0,
          size: 50,
          totalElements: content.length,
          totalPages: 1,
        },
      });
      return true;
    }
    const reward = rewards.find((entry) => entry.id === id);
    if (!reward) {
      refuse(404, "NOT_FOUND");
      return true;
    }
    if (method !== "GET" && stale(reward.version)) return true;
    if (method === "PUT") {
      if (reward.archivedAt) {
        refuse(409, "LOYALTY_ARCHIVED");
        return true;
      }
      const { id: kept, redemptionCount } = reward;
      for (const field of Object.keys(reward)) delete reward[field];
      Object.assign(reward, body(), {
        id: kept,
        redemptionCount,
        version: Number(call.header("if-match")?.replaceAll('"', "")) + 1,
      });
    }
    if (method === "DELETE") {
      reward.archivedAt = new Date().toISOString();
      reward.version += 1;
      send(204);
      return true;
    }
    if (method === "POST" && action === "restore") {
      delete reward.archivedAt;
      reward.version += 1;
    }
    send(200, shown(reward), tag(reward.version));
    return true;
  }
  // Tiers.
  const live = tiers.filter((tier) => !tier.archivedAt);
  const clash = (wanted: Tier, self?: string) => {
    const others = live.filter((tier) => tier.id !== self);
    if (
      others.some(
        (tier) => tier.name.toLowerCase() === wanted.name.toLowerCase(),
      )
    )
      return "LOYALTY_TIER_NAME_TAKEN";
    if (others.some((tier) => tier.minPoints === wanted.minPoints))
      return "LOYALTY_TIER_THRESHOLD_TAKEN";
    return undefined;
  };
  if (!id) {
    if (method === "POST") {
      const wanted = body();
      const taken = clash(wanted);
      if (taken) {
        refuse(409, taken);
        return true;
      }
      made += 1;
      const tier: Tier = {
        ...wanted,
        id: uuid(860 + made),
        memberCount: 0,
        version: 0,
      };
      tiers.push(tier);
      send(201, tier, tag(0));
      return true;
    }
    const content = [...live].sort((a, b) => a.minPoints - b.minPoints);
    send(200, {
      content,
      page: {
        number: 0,
        size: 50,
        totalElements: content.length,
        totalPages: 1,
      },
    });
    return true;
  }
  const tier = live.find((entry) => entry.id === id);
  if (!tier) {
    refuse(404, "NOT_FOUND");
    return true;
  }
  if (method !== "GET" && stale(tier.version)) return true;
  if (method === "DELETE") {
    if (
      rewards.some((reward) => reward.minTierId === id && !reward.archivedAt)
    ) {
      refuse(409, "LOYALTY_TIER_IN_USE");
      return true;
    }
    tier.archivedAt = new Date().toISOString();
    send(204);
    return true;
  }
  if (method === "PUT") {
    const wanted = body();
    const taken = clash(wanted, id);
    if (taken) {
      refuse(409, taken);
      return true;
    }
    Object.assign(tier, wanted, { version: tier.version + 1 });
  }
  send(200, tier, tag(tier.version));
  return true;
}

// Members, their points and the campaigns (DS-62). As the backend: managers
// and owners read; a manager's adjustment over 500 points waits for an
// owner; only owners see what waits, export, set a tier by hand and change
// campaigns. A manager reads a member's email with most of it hidden.
type Waiting = {
  id: string;
  userId: string;
  points: number;
  reason: string;
  internalNote?: string;
  requestedAt: string;
  status: string;
  why: string;
};
type Campaign = Record<string, unknown> & {
  id: string;
  version: number;
  active?: boolean;
  archivedAt?: string;
};
type Desk = {
  balance: number;
  ledger: Record<string, unknown>[];
  waiting: Waiting[];
  override?: Record<string, unknown>;
  campaigns: Campaign[];
};
const desks = new Map<string, Desk>();
const noor = uuid(901);
const desk = (slug: string) => {
  const found = desks.get(slug) ?? {
    balance: 310,
    ledger: [
      {
        id: uuid(911),
        type: "EARN",
        points: 42,
        createdAt: "2026-12-24T20:00:00Z",
      },
      {
        id: uuid(912),
        type: "REDEEM",
        points: -200,
        rewardName: "$10 off",
        createdAt: "2026-12-12T20:00:00Z",
      },
    ],
    waiting: [],
    campaigns: [
      {
        id: uuid(921),
        name: "Double points Tuesday",
        type: "MULTIPLIER",
        multiplier: "2.00",
        daysOfWeek: ["TUESDAY"],
        locationIds: [],
        menuItemIds: [],
        startsAt: "2027-01-05T06:00:00Z",
        active: true,
        membersReached: 214,
        pointsAwarded: 9840,
        version: 4,
      },
    ],
  };
  desks.set(slug, found);
  return found;
};

function memberRoutes(call: Call): boolean {
  const { route, role, search, send, refuse, method } = call;
  const [, , kind, id, action, more] = (route.split(" ")[1] ?? "").split("/");
  if (!["members", "pending-adjustments", "campaigns"].includes(kind ?? ""))
    return false;
  const owner = role === "OWNER";
  if (role !== "MANAGER" && !owner) {
    refuse(403, "FORBIDDEN");
    return true;
  }
  const here = desk(call.slug);
  const { tiers } = shop(call.slug);
  const body = () => JSON.parse(call.body || "{}");
  const email = owner ? "noor@example.test" : "n***@example.test";
  const gold = tiers.find((tier) => tier.name === "Gold") ?? tiers[0];

  if (kind === "members") {
    if (!id) {
      const asked = (search.get("search") ?? "").toLowerCase();
      send(200, {
        members: "noor aziz".includes(asked)
          ? [
              {
                userId: noor,
                name: "Noor Aziz",
                email,
                tierName: here.override?.tierName ?? gold?.name,
                tierOverridden: Boolean(here.override),
                balance: here.balance,
                lastActivityAt: "2026-12-24T20:00:00Z",
              },
            ]
          : [],
      });
      return true;
    }
    if (id === "export") {
      if (!owner) refuse(403, "FORBIDDEN");
      else
        call.send(200, undefined, {
          "Content-Type": "text/csv",
          "Content-Disposition": 'attachment; filename="members.csv"',
        });
      return true;
    }
    if (id !== noor) {
      refuse(404, "NOT_FOUND");
      return true;
    }
    const detail = () => ({
      userId: noor,
      name: "Noor Aziz",
      email,
      accountActive: true,
      rewardsRedeemed: 4,
      version: 7,
      standing: {
        balance: here.balance,
        lifetimePoints: 1240,
        joinedAt: "2026-03-09T15:00:00Z",
        tier: gold ? { id: gold.id, name: gold.name } : undefined,
      },
      ...(here.override ? { tierOverride: here.override } : {}),
    });
    if (!action) {
      send(200, detail());
      return true;
    }
    if (action === "transactions") {
      send(200, { transactions: here.ledger });
      return true;
    }
    if (action === "adjustments" && method === "POST") {
      const sent = body();
      if (!String(sent.reason ?? "").trim()) {
        refuse(400, "VALIDATION_FAILED", [{ field: "reason" }]);
        return true;
      }
      made += 1;
      if (!owner && Math.abs(sent.points) > 500) {
        const held: Waiting = {
          id: uuid(930 + made),
          userId: noor,
          points: sent.points,
          reason: sent.reason,
          internalNote: sent.internalNote,
          requestedAt: new Date().toISOString(),
          status: "PENDING",
          why: "OVER_ONE_ADJUSTMENT",
        };
        here.waiting.push(held);
        send(202, held);
        return true;
      }
      here.balance += sent.points;
      here.ledger.unshift({
        id: uuid(940 + made),
        type: "ADJUSTMENT",
        points: sent.points,
        reason: sent.reason,
        internalNote: sent.internalNote,
        createdAt: new Date().toISOString(),
      });
      send(200, {
        id: uuid(940 + made),
        points: sent.points,
        balanceAfter: here.balance,
      });
      return true;
    }
    if (action === "tier-override" && owner) {
      if (method === "PUT") {
        const tier = tiers.find((one) => one.id === body().tierId);
        here.override = {
          inForce: true,
          tierId: tier?.id,
          tierName: tier?.name,
          ...body(),
        };
        send(200, detail());
      } else {
        here.override = undefined;
        send(204);
      }
      return true;
    }
    refuse(403, "FORBIDDEN");
    return true;
  }

  if (kind === "pending-adjustments") {
    if (!owner) {
      refuse(403, "FORBIDDEN");
      return true;
    }
    if (!id) {
      send(
        200,
        here.waiting.filter((one) => one.status === "PENDING"),
      );
      return true;
    }
    const one = here.waiting.find((held) => held.id === id);
    if (one?.status !== "PENDING") {
      refuse(409, "LOYALTY_PENDING_ADJUSTMENT_DECIDED");
      return true;
    }
    one.status = action === "approve" ? "APPROVED" : "DECLINED";
    if (action === "approve") {
      here.balance += one.points;
      here.ledger.unshift({
        id: uuid(950 + here.ledger.length),
        type: "ADJUSTMENT",
        points: one.points,
        reason: one.reason,
        internalNote: one.internalNote,
        createdAt: new Date().toISOString(),
      });
    }
    send(200, one);
    return true;
  }

  // Campaigns.
  const statusOfCampaign = (one: Campaign) =>
    one.archivedAt ? "ARCHIVED" : one.active ? "ACTIVE" : "PAUSED";
  const shown = (one: Campaign) => ({ ...one, status: statusOfCampaign(one) });
  if (method !== "GET" && !owner) {
    refuse(403, "FORBIDDEN");
    return true;
  }
  if (!id) {
    if (method === "POST") {
      made += 1;
      const one: Campaign = {
        ...body(),
        id: uuid(960 + made),
        version: 0,
        membersReached: 0,
        pointsAwarded: 0,
      };
      here.campaigns.push(one);
      send(201, shown(one), { ETag: '"0"' });
      return true;
    }
    const archived = search.getAll("status").includes("ARCHIVED");
    const content = here.campaigns
      .filter((one) => Boolean(one.archivedAt) === archived)
      .map(shown);
    send(200, {
      content,
      page: { number: 0, size: 50, totalElements: content.length },
    });
    return true;
  }
  const one = here.campaigns.find((entry) => entry.id === id);
  if (!one) {
    refuse(404, "NOT_FOUND");
    return true;
  }
  if (method !== "GET" && call.header("if-match") !== `"${one.version}"`) {
    refuse(412, "PRECONDITION_FAILED");
    return true;
  }
  if (method === "PUT")
    Object.assign(one, body(), { version: one.version + 1 });
  if (method === "DELETE") {
    one.archivedAt = new Date().toISOString();
    one.version += 1;
    send(204);
    return true;
  }
  if (method === "POST" && action === "restore") {
    one.archivedAt = undefined;
    one.active = false;
    one.version += 1;
  }
  void more;
  send(200, shown(one), { ETag: `"${one.version}"` });
  return true;
}

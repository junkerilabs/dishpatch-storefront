import type { CouponRequest, CouponResponse } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatMoney } from "@/lib/money";
import { problemText } from "../problems";

// The words and checks of a promo code. The backend decides what an order
// gets; this only says a code's terms in plain words and refuses a form the
// backend would refuse, before anything is sent.

export type Kind = CouponRequest["type"];

export const kinds: readonly { value: Kind; label: string; hint: string }[] = [
  {
    value: "PERCENTAGE",
    label: "Percent off",
    hint: "A share off the order, such as 10%.",
  },
  {
    value: "FIXED_AMOUNT",
    label: "Amount off",
    hint: "A set amount off the order, such as $5.",
  },
  {
    value: "SPEND_X_GET_Y",
    label: "Spend and save",
    hint: "An amount off once the order reaches a spend, such as $5 off $30.",
  },
  {
    value: "FREE_ITEM",
    label: "Free item",
    hint: "One menu item free when it is in the order.",
  },
];

/** A code as it is typed. Amounts and counts stay text until they are checked. */
export type PromoForm = {
  code: string;
  description: string;
  kind: Kind;
  percentOff: string;
  amountOff: string;
  minimumSpend: string;
  freeItemId: string;
  maximumDiscount: string;
  minimumOrder: string;
  /** "2026-12-31" and "17:00", on a clock in the restaurant's time zone. */
  startDate: string;
  startTime: string;
  /** Empty for a code with no end. */
  endDate: string;
  endTime: string;
  maxUses: string;
  maxUsesPerCustomer: string;
  firstOrderOnly: boolean;
  locationIds: string[];
  itemIds: string[];
  categoryIds: string[];
  /** Kept as the backend has it: this screen does not choose guests. */
  customerIds: string[];
};

export type FormErrors = Partial<Record<keyof PromoForm, string>>;

const two = (value: number) => String(value).padStart(2, "0");

/** The date and time a clock in a zone shows at a moment. */
export function clockIn(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(instant);
  const part = (type: string) =>
    Number(parts.find((entry) => entry.type === type)?.value ?? 0);
  return {
    date: `${part("year")}-${two(part("month"))}-${two(part("day"))}`,
    time: `${two(part("hour"))}:${two(part("minute"))}`,
  };
}

/** The moment a clock in a zone shows this date and time, or nothing. */
export function momentOf(
  date: string,
  time: string,
  timeZone: string,
): Date | undefined {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const clock = /^(\d{2}):(\d{2})$/.exec(time);
  if (!day || !clock) return undefined;
  const wanted = Date.UTC(
    Number(day[1]),
    Number(day[2]) - 1,
    Number(day[3]),
    Number(clock[1]),
    Number(clock[2]),
  );
  let guess = wanted;
  // The zone's offset at the guess moves it; twice settles a clock change.
  for (let round = 0; round < 2; round++) {
    const shown = clockIn(new Date(guess), timeZone);
    const seen = Date.parse(`${shown.date}T${shown.time}:00Z`);
    guess += wanted - seen;
  }
  return new Date(guess);
}

/** A new code: percent off, starting today. */
export function emptyForm(now: Date, timeZone: string): PromoForm {
  return {
    code: "",
    description: "",
    kind: "PERCENTAGE",
    percentOff: "",
    amountOff: "",
    minimumSpend: "",
    freeItemId: "",
    maximumDiscount: "",
    minimumOrder: "",
    startDate: clockIn(now, timeZone).date,
    startTime: "00:00",
    endDate: "",
    endTime: "23:59",
    maxUses: "",
    maxUsesPerCustomer: "",
    firstOrderOnly: false,
    locationIds: [],
    itemIds: [],
    categoryIds: [],
    customerIds: [],
  };
}

/** A saved code as the form shows it. */
export function formOf(coupon: CouponResponse, timeZone: string): PromoForm {
  const start = coupon.validFrom
    ? clockIn(new Date(coupon.validFrom), timeZone)
    : { date: "", time: "00:00" };
  const end = coupon.validUntil
    ? clockIn(new Date(coupon.validUntil), timeZone)
    : { date: "", time: "23:59" };
  return {
    code: coupon.code ?? "",
    description: coupon.description ?? "",
    kind: coupon.type ?? "PERCENTAGE",
    percentOff: coupon.percentOff ?? "",
    amountOff: coupon.amountOff ?? "",
    minimumSpend: coupon.minimumSpend ?? "",
    freeItemId: coupon.freeItemId ?? "",
    maximumDiscount: coupon.maximumDiscount ?? "",
    minimumOrder: coupon.minimumOrder ?? "",
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    maxUses: coupon.maxUses ? String(coupon.maxUses) : "",
    maxUsesPerCustomer: coupon.maxUsesPerCustomer
      ? String(coupon.maxUsesPerCustomer)
      : "",
    firstOrderOnly: coupon.firstOrderOnly ?? false,
    locationIds: coupon.locationIds ?? [],
    itemIds: coupon.itemIds ?? [],
    categoryIds: coupon.categoryIds ?? [],
    customerIds: coupon.customerIds ?? [],
  };
}

/** A typed amount as the backend takes it ("5.00"), or nothing if it is not one. */
export function typedAmount(text: string): string | undefined {
  const clean = text.trim().replace(/^\$/, "");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(clean)) return undefined;
  return Number(clean).toFixed(2);
}

/** A typed share ("10", "12.5%"), more than 0 and at most 100. */
export function typedPercent(text: string): string | undefined {
  const clean = text.trim().replace(/%$/, "").trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(clean)) return undefined;
  const value = Number(clean);
  return value > 0 && value <= 100 ? String(value) : undefined;
}

/** A typed count of at least 1. */
export function typedCount(text: string): number | undefined {
  const clean = text.trim();
  if (!/^\d{1,7}$/.test(clean)) return undefined;
  const value = Number(clean);
  return value >= 1 ? value : undefined;
}

/**
 * Checks the form the way the backend will, and builds the request with only
 * the fields its kind takes.
 */
export function checkForm(
  form: PromoForm,
  timeZone: string,
): { request?: CouponRequest; errors: FormErrors } {
  const errors: FormErrors = {};
  const code = form.code.trim();
  if (!code) errors.code = "Give the code guests will type.";
  else if (/\s/.test(code)) errors.code = "A code cannot have spaces.";
  else if (code.length > 50) errors.code = "A code is at most 50 characters.";
  if (form.description.length > 500)
    errors.description = "The note is at most 500 characters.";

  const terms: Partial<CouponRequest> = {};
  const positive = (text: string) => {
    const amount = typedAmount(text);
    return amount && Number(amount) > 0 ? amount : undefined;
  };
  if (form.kind === "PERCENTAGE") {
    terms.percentOff = typedPercent(form.percentOff);
    if (!terms.percentOff)
      errors.percentOff = "Give a share from 0.01 to 100, such as 10.";
  }
  if (form.kind === "FIXED_AMOUNT" || form.kind === "SPEND_X_GET_Y") {
    terms.amountOff = positive(form.amountOff);
    if (!terms.amountOff)
      errors.amountOff = "Give an amount more than zero, such as 5.00.";
  }
  if (form.kind === "SPEND_X_GET_Y") {
    terms.minimumSpend = positive(form.minimumSpend);
    if (!terms.minimumSpend)
      errors.minimumSpend = "Give the spend that earns it, such as 30.00.";
    else if (
      terms.amountOff &&
      Number(terms.amountOff) > Number(terms.minimumSpend)
    )
      errors.amountOff = "The amount off cannot be more than the spend.";
  }
  if (form.kind === "FREE_ITEM") {
    if (form.freeItemId) terms.freeItemId = form.freeItemId;
    else errors.freeItemId = "Choose the item that is free.";
  }

  const optional = (
    field: "maximumDiscount" | "minimumOrder",
    words: string,
    zeroAllowed: boolean,
  ) => {
    if (!form[field].trim()) return;
    const amount = typedAmount(form[field]);
    if (!amount || (!zeroAllowed && Number(amount) === 0))
      errors[field] = words;
    else terms[field] = amount;
  };
  // A cap only means something where the discount follows the order.
  if (form.kind === "PERCENTAGE" || form.kind === "FREE_ITEM")
    optional(
      "maximumDiscount",
      "Give an amount more than zero, or leave it empty for no cap.",
      false,
    );
  optional("minimumOrder", "Give an amount, such as 20.00.", true);

  const start = momentOf(form.startDate, form.startTime, timeZone);
  if (!start) errors.startDate = "Give the day and time it starts.";
  let end: Date | undefined;
  if (form.endDate) {
    end = momentOf(form.endDate, form.endTime, timeZone);
    if (!end) errors.endDate = "Give the time it ends, or clear the end date.";
    else if (start && end <= start)
      errors.endDate = "It must end after it starts.";
  }

  for (const field of ["maxUses", "maxUsesPerCustomer"] as const) {
    if (!form[field].trim()) continue;
    const count = typedCount(form[field]);
    if (count) terms[field] = count;
    else errors[field] = "Give a whole number of 1 or more, or leave it empty.";
  }
  if (
    terms.maxUses &&
    terms.maxUsesPerCustomer &&
    terms.maxUsesPerCustomer > terms.maxUses
  )
    errors.maxUsesPerCustomer =
      "One guest cannot use it more often than everyone together.";

  if (Object.keys(errors).length > 0 || !start) return { errors };
  return {
    errors,
    request: {
      code,
      type: form.kind,
      ...(form.description.trim()
        ? { description: form.description.trim() }
        : {}),
      ...terms,
      validFrom: start.toISOString(),
      ...(end ? { validUntil: end.toISOString() } : {}),
      firstOrderOnly: form.firstOrderOnly,
      locationIds: form.locationIds,
      itemIds: form.itemIds,
      categoryIds: form.categoryIds,
      customerIds: form.customerIds,
    },
  };
}

/** What is needed to put a code's terms in words. */
export type Words = {
  currency: string | undefined;
  timeZone: string;
  itemName: (id: string) => string | undefined;
  categoryName: (id: string) => string | undefined;
  locationName: (id: string) => string | undefined;
};

const money = (amount: string | undefined, currency: string | undefined) =>
  amount === undefined
    ? ""
    : currency
      ? formatMoney({ amount, currency })
      : amount;

const listed = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** "3 items" for names that are not known or too many to say. */
export function named(
  ids: readonly string[],
  nameOf: (id: string) => string | undefined,
  noun: string,
  plural = `${noun}s`,
) {
  const names = ids.map(nameOf);
  if (names.length > 3 || names.some((name) => !name))
    return `${ids.length} ${ids.length === 1 ? noun : plural}`;
  return listed(names as string[]);
}

/** The terms a sentence is made from: a saved code or a checked form. */
type Terms = Pick<
  CouponRequest,
  | "type"
  | "percentOff"
  | "amountOff"
  | "minimumSpend"
  | "freeItemId"
  | "maximumDiscount"
  | "minimumOrder"
  | "validFrom"
  | "validUntil"
  | "maxUses"
  | "maxUsesPerCustomer"
  | "firstOrderOnly"
  | "locationIds"
  | "itemIds"
  | "categoryIds"
  | "customerIds"
>;

/** What the code is off: the whole order, or the items it is limited to. */
function scope(terms: Terms, words: Words) {
  const parts = [
    ...(terms.itemIds?.length
      ? [named(terms.itemIds, words.itemName, "item")]
      : []),
    ...(terms.categoryIds?.length
      ? [
          `everything in ${named(terms.categoryIds, words.categoryName, "category", "categories")}`,
        ]
      : []),
  ];
  return parts.length > 0 ? parts.join(" and ") : undefined;
}

/** "10% off the order", "$5.00 off when the order reaches $30.00". */
export function offerWords(terms: Terms, words: Words): string {
  const on = scope(terms, words);
  const cap = terms.maximumDiscount
    ? `, up to ${money(terms.maximumDiscount, words.currency)}`
    : "";
  switch (terms.type) {
    case "PERCENTAGE":
      return `${Number(terms.percentOff)}% off ${on ?? "the order"}${cap}`;
    case "FIXED_AMOUNT":
      return `${money(terms.amountOff, words.currency)} off ${on ?? "the order"}`;
    case "SPEND_X_GET_Y":
      return `${money(terms.amountOff, words.currency)} off when ${on ? `${on} come` : "the order comes"} to ${money(terms.minimumSpend, words.currency)} or more`;
    case "FREE_ITEM": {
      const item =
        (terms.freeItemId && words.itemName(terms.freeItemId)) ?? "item";
      return `A free ${item} when it is in the order${on ? ` with ${on}` : ""}${cap}`;
    }
    default:
      return "";
  }
}

const dayWords = (instant: string, timeZone: string, now = new Date()) => {
  const date = new Date(instant);
  const sameYear =
    clockIn(date, timeZone).date.slice(0, 4) ===
    clockIn(now, timeZone).date.slice(0, 4);
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
};

const timeWords = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(instant));

/** Who may use it and how often: the line under the offer. */
export function limitWords(terms: Terms, words: Words): string[] {
  const limits: string[] = [];
  if (terms.firstOrderOnly) limits.push("First order only");
  if (terms.minimumOrder && Number(terms.minimumOrder) > 0)
    limits.push(
      `Orders of ${money(terms.minimumOrder, words.currency)} or more`,
    );
  if (terms.locationIds?.length)
    limits.push(
      `At ${named(terms.locationIds, words.locationName, "location")} only`,
    );
  if (terms.customerIds?.length)
    limits.push(
      `For ${terms.customerIds.length} chosen ${terms.customerIds.length === 1 ? "guest" : "guests"}`,
    );
  if (terms.maxUsesPerCustomer)
    limits.push(
      terms.maxUsesPerCustomer === 1
        ? "Once per guest"
        : `${terms.maxUsesPerCustomer} times per guest`,
    );
  if (terms.maxUses)
    limits.push(
      `${terms.maxUses.toLocaleString("en-US")} ${terms.maxUses === 1 ? "use" : "uses"} in all`,
    );
  return limits;
}

/**
 * The whole offer in one sentence, shown before saving: "Guests who type
 * WELCOME10 get 10% off the order. First order only. From Dec 1, 12:00 AM
 * with no end date."
 */
export function sentence(code: string, terms: Terms, words: Words): string {
  const from = `${dayWords(terms.validFrom, words.timeZone)}, ${timeWords(terms.validFrom, words.timeZone)}`;
  const dates = terms.validUntil
    ? `From ${from} until ${dayWords(terms.validUntil, words.timeZone)}, ${timeWords(terms.validUntil, words.timeZone)}`
    : `From ${from}, with no end date`;
  const offer = offerWords(terms, words);
  return [
    `Guests who type ${code.toUpperCase()} get ${offer.charAt(0).toLowerCase()}${offer.slice(1)}`,
    ...limitWords(terms, words),
    dates,
  ]
    .map((part) => `${part}.`)
    .join(" ");
}

/** A saved code's terms, for the sentence. */
export function termsOf(coupon: CouponResponse): Terms {
  return {
    ...coupon,
    type: coupon.type ?? "PERCENTAGE",
    validFrom: coupon.validFrom ?? new Date(0).toISOString(),
  };
}

/** Where a code stands today. */
export type Standing = "on" | "soon" | "ended" | "spent" | "off";

export function standing(coupon: CouponResponse, now: Date): Standing {
  if (coupon.archivedAt) return "off";
  if (coupon.validUntil && new Date(coupon.validUntil) < now) return "ended";
  if (coupon.maxUses && (coupon.usesCount ?? 0) >= coupon.maxUses)
    return "spent";
  if (coupon.validFrom && new Date(coupon.validFrom) > now) return "soon";
  return "on";
}

/** The "Ends" column: "No end date", "Dec 31", "Ended Oct 24", "Starts Jan 2". */
export function endsWords(
  coupon: CouponResponse,
  now: Date,
  timeZone: string,
): string {
  const state = standing(coupon, now);
  if (state === "soon" && coupon.validFrom)
    return `Starts ${dayWords(coupon.validFrom, timeZone, now)}`;
  if (!coupon.validUntil) return "No end date";
  const day = dayWords(coupon.validUntil, timeZone, now);
  return state === "ended" || new Date(coupon.validUntil) < now
    ? `Ended ${day}`
    : day;
}

/** A code's numbers, as `GET /coupons/{id}/stats` sends them. */
export type CodeStats = {
  /** Uses held by orders that wait for payment. */
  held: number;
  /** Uses kept by paid orders. */
  used: number;
  /** Uses given back. */
  released: number;
  /** The discount paid orders kept, one total per currency. */
  discounts: { amount: string; currency: string }[];
};

/**
 * Reads a code's numbers. The API description names this answer like the
 * rewards program's numbers, so the generated type is the wrong one; this
 * takes only what the backend really sends.
 */
export function codeStats(data: unknown): CodeStats | undefined {
  if (!data || typeof data !== "object") return undefined;
  const given = data as Record<string, unknown>;
  const count = (value: unknown) => (typeof value === "number" ? value : 0);
  if (typeof given.used !== "number") return undefined;
  return {
    held: count(given.held),
    used: given.used,
    released: count(given.released),
    discounts: Array.isArray(given.discounts)
      ? given.discounts.flatMap((entry: unknown) => {
          const { amount, currency } = (entry ?? {}) as Record<string, unknown>;
          return (typeof amount === "string" || typeof amount === "number") &&
            typeof currency === "string"
            ? [{ amount: String(amount), currency }]
            : [];
        })
      : [],
  };
}

/** "$118.00", or "$118.00 and €20.00" when orders were in two currencies. */
export const discountWords = (stats: CodeStats) =>
  stats.discounts.length === 0
    ? "None yet"
    : listed(stats.discounts.map((total) => formatMoney(total)));

/** The export holds the newest uses only, up to this many. */
export const exportLimit = 10_000;

/** What the export file holds, said before it is downloaded. */
export function exportWords(stats: CodeStats | undefined) {
  const total = stats ? stats.held + stats.used + stats.released : undefined;
  if (total !== undefined && total > exportLimit)
    return `The file stops at ${exportLimit.toLocaleString("en-US")} uses: it has the newest ${exportLimit.toLocaleString("en-US")} of this code’s ${total.toLocaleString("en-US")}.`;
  return `The file has one row for each use: when, the order, the guest, where the use stands and the discount. It stops at the newest ${exportLimit.toLocaleString("en-US")} uses.`;
}

export const useStatusWords = {
  RESERVED: "Waiting for payment",
  USED: "Used",
  RELEASED: "Given back",
} as const;

/** What to tell the owner when the backend refuses a code. */
export function promoProblem(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.code === "COUPON_CODE_TAKEN")
      return "Another code already has this name, also among the switched-off ones. Capitals do not count. Choose another name.";
    if (error.code === "COUPON_TARGET_NOT_FOUND")
      return "A location, item or category this code names no longer exists. Untick it and save again.";
    if (error.code === "COUPON_TERMS_INVALID")
      return "These terms do not fit this kind of code. Check the amounts, dates and limits, then save again.";
  }
  return problemText(error);
}

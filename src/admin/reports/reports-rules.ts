import type {
  OrderDayResponse,
  SalesCurrencyResponse,
  SalesTotalsResponse,
  SalesWeekdayHourResponse,
  SalesWeekdayResponse,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { isPaidThere, paidWhere, serviceName } from "@/lib/how-paid";
import { formatMoney } from "@/lib/money";
import { fulfillmentName, hourName } from "../dashboard/dashboard-rules";

export const periods = ["7", "30", "90", "custom"] as const;
export type Period = (typeof periods)[number];
export const periodNames: Record<Period, string> = {
  "7": "7 days",
  "30": "30 days",
  "90": "90 days",
  custom: "Custom",
};
/** The backend takes a range of at most this many days. */
export const MOST_DAYS = 366;

const iso = (date: Date) => date.toISOString().slice(0, 10);
const at = (day: string) => new Date(`${day}T00:00:00Z`);
const isDay = (day: string | undefined): day is string =>
  Boolean(day && /^\d{4}-\d{2}-\d{2}$/.test(day)) &&
  !Number.isNaN(at(day as string).getTime());

/** Today's date where the location is, or where the browser is. */
export function todayIn(zone: string | undefined, now = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA").format(now);
  }
}

/** How many days a range covers, both ends counted. */
export const daysIn = (from: string, to: string) =>
  Math.round((at(to).getTime() - at(from).getTime()) / 86_400_000) + 1;

/** Every day from the first to the last. */
export function eachDay(from: string, to: string) {
  const days: string[] = [];
  if (!isDay(from) || !isDay(to)) return days;
  for (
    const day = at(from);
    iso(day) <= to && days.length <= MOST_DAYS;
    day.setUTCDate(day.getUTCDate() + 1)
  )
    days.push(iso(day));
  return days;
}

export type Range = { from: string; to: string };

/** A period that ends today. */
export function rangeOf(days: number, today: string): Range {
  const from = at(today);
  from.setUTCDate(from.getUTCDate() - (days - 1));
  return { from: iso(from), to: today };
}

/** What is wrong with a custom range, in words, or nothing. */
export function customProblem(
  from: string | undefined,
  to: string | undefined,
  today: string,
) {
  if (!isDay(from) || !isDay(to)) return "Choose the first and the last day.";
  if (to < from) return "The last day is before the first day.";
  if (to > today) return "The last day cannot be after today.";
  if (daysIn(from, to) > MOST_DAYS)
    return `A period can be at most ${MOST_DAYS} days. This one is ${daysIn(from, to)}.`;
  return undefined;
}

const long = (day: string, year: boolean) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: year ? "numeric" : undefined,
  }).format(at(day));
const short = (day: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(at(day));

/** "November 23 to December 22", with the years when they differ. */
export function rangeWords(from: string | undefined, to: string | undefined) {
  if (!isDay(from) || !isDay(to)) return undefined;
  const years = from.slice(0, 4) !== to.slice(0, 4);
  return from === to
    ? long(from, true)
    : `${long(from, years)} to ${long(to, years)}`;
}
export const dayWords = (day: string | undefined) =>
  isDay(day) ? short(day) : "";

/** What the numbers are compared with: the server's own earlier days. */
export function beforeWords(
  period: Period,
  previousFrom: string | undefined,
  previousTo: string | undefined,
) {
  if (period !== "custom") return `vs the ${period} days before`;
  if (!isDay(previousFrom) || !isDay(previousTo)) return undefined;
  return `vs ${short(previousFrom)} to ${short(previousTo)}`;
}

export type Change = {
  direction: "up" | "down" | "same";
  /** "9%", "$0.74", "4 pts": always without a sign. */
  text: string;
};
const direction = (difference: number): Change["direction"] =>
  difference > 0 ? "up" : difference < 0 ? "down" : "same";
const number = (value: string | number | undefined) =>
  value === undefined || value === "" || Number.isNaN(Number(value))
    ? undefined
    : Number(value);

/** By how many percent a total moved. Nothing when there is no "before". */
export function percentChange(
  now: string | number | undefined,
  before: string | number | undefined,
): Change | undefined {
  const a = number(now);
  const b = number(before);
  if (a === undefined || b === undefined || b === 0) return undefined;
  const percent = Math.round(((a - b) / b) * 100);
  return { direction: direction(percent), text: `${Math.abs(percent)}%` };
}

/** By how much money an average moved. */
export function moneyChange(
  now: string | undefined,
  before: string | undefined,
  currency: string | undefined,
): Change | undefined {
  const a = number(now);
  const b = number(before);
  if (a === undefined || b === undefined || b === 0) return undefined;
  const cents = Math.round(a * 100) - Math.round(b * 100);
  return {
    direction: direction(cents),
    text: formatMoney({ amount: (Math.abs(cents) / 100).toFixed(2), currency }),
  };
}

/** A part of a whole in whole percent, or nothing when there is no whole. */
export function share(part: number | undefined, whole: number | undefined) {
  if (part === undefined || !whole) return undefined;
  return Math.round((part / whole) * 100);
}

/** Orders from returning guests, as a share of all orders. */
export const regulars = (totals: SalesTotalsResponse | undefined) =>
  share(totals?.returningGuestOrders, totals?.orders);

/** By how many points a share moved. */
export function pointsChange(
  now: number | undefined,
  before: number | undefined,
): Change | undefined {
  if (now === undefined || before === undefined) return undefined;
  const points = now - before;
  return {
    direction: direction(points),
    text: `${Math.abs(points)} ${Math.abs(points) === 1 ? "pt" : "pts"}`,
  };
}

export type DaySales = {
  date: string;
  orders: number;
  /** Food and drink, before tax and tips, as a decimal string. */
  foodSales: string;
};

/**
 * One row per day of the range in one currency. The backend sends a row per
 * day, location and way of ordering, and only for days that had orders: the
 * rows of a day are added, in cents, and a day without rows had none.
 */
export function salesPerDay(
  days: readonly OrderDayResponse[] | undefined,
  currency: string | undefined,
  range: Range,
): DaySales[] {
  const sums = new Map<string, { orders: number; cents: number }>();
  for (const row of days ?? []) {
    if (row.currency !== currency || !row.date) continue;
    const sum = sums.get(row.date) ?? { orders: 0, cents: 0 };
    sum.orders += row.orders ?? 0;
    sum.cents += Math.round(Number(row.foodSales ?? 0) * 100);
    sums.set(row.date, sum);
  }
  return eachDay(range.from, range.to).map((date) => ({
    date,
    orders: sums.get(date)?.orders ?? 0,
    foodSales: ((sums.get(date)?.cents ?? 0) / 100).toFixed(2),
  }));
}

export const weekdays = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;
export type Weekday = (typeof weekdays)[number];
export const weekdayName = (weekday: string | undefined) =>
  weekday ? `${weekday[0]}${weekday.slice(1, 3).toLowerCase()}` : "";
export const weekdayLongName = (weekday: string | undefined) =>
  weekday ? `${weekday[0]}${weekday.slice(1).toLowerCase()}` : "";

export type Heat = {
  hours: number[];
  rows: {
    weekday: Weekday;
    /** Average orders in each hour of `hours`, on this weekday. */
    cells: number[];
  }[];
  most: number;
};

/**
 * Average orders per hour for each weekday: the orders of that weekday and
 * hour, over how many of that weekday the range had. Hours run from the
 * first to the last that had an order. Nothing when the backend sent none.
 */
export function heatOf(
  cells: readonly SalesWeekdayHourResponse[] | undefined,
  byWeekday: readonly SalesWeekdayResponse[] | undefined,
): Heat | undefined {
  const busy = (cells ?? []).filter(
    (cell) => (cell.orders ?? 0) > 0 && cell.hour !== undefined,
  );
  if (busy.length === 0) return undefined;
  const first = Math.min(...busy.map((cell) => cell.hour as number));
  const last = Math.max(...busy.map((cell) => cell.hour as number));
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const count = new Map(
    (byWeekday ?? []).map((day) => [day.weekday, day.days ?? 0]),
  );
  const rows = weekdays.map((weekday) => ({
    weekday,
    cells: hours.map((hour) => {
      const orders =
        busy.find((cell) => cell.weekday === weekday && cell.hour === hour)
          ?.orders ?? 0;
      const days = count.get(weekday) || 1;
      return Math.round((orders / days) * 10) / 10;
    }),
  }));
  return {
    hours,
    rows,
    most: Math.max(...rows.flatMap((row) => row.cells)),
  };
}

/** Which of five shades a cell gets: 0 for none, 5 for the busiest. */
export const heatLevel = (value: number, most: number) =>
  value <= 0 || most <= 0 ? 0 : Math.max(1, Math.ceil((value / most) * 5));

const paymentNames: Readonly<Record<string, string>> = {
  ONLINE: "Card, online",
  CASH_ON_PICKUP: "Cash at pickup",
  CASH_ON_DELIVERY: "Cash on delivery",
  CASH_AT_TILL: "Cash at the till",
  CARD_AT_TILL: "Card at the till",
  GIFT_CARD: "Gift card",
  SPLIT: "Several payments at the till",
  ELSEWHERE: "Paid elsewhere",
};
export const paymentName = (method: string | undefined) =>
  paymentNames[method ?? ""] ?? serviceName(method) ?? "Other";

const channelNames: Readonly<Record<string, string>> = {
  WEBSITE: "Website",
  APP: "App",
  TILL: "Till",
  DOORDASH: "DoorDash",
  GRUBHUB: "Grubhub",
  OTHER_WEBSITE: "Other website",
  OTHER_TILL: "Other till",
};
/** Where orders were placed (KAN-434). */
export const channelName = (channel: string | undefined) =>
  channelNames[channel ?? ""] ?? "Other";

/**
 * Each way to pay with its name. The restaurant's own ones, such as a house
 * gift voucher, come one by one in place of their sum (KAN-461). So do the
 * places that orders were made and paid at: the backend keeps one sum for
 * them, and the sums by channel say which place took how much (KAN-435).
 */
export const waysToPay = ({
  byPaymentMethod = [],
  customTenders = [],
  byChannel = [],
}: SalesCurrencyResponse) => [
  ...byPaymentMethod
    .filter(({ paymentMethod }) => paymentMethod !== "CUSTOM_TENDER")
    .flatMap((row) => {
      const places =
        row.paymentMethod === "ELSEWHERE"
          ? byChannel.filter(({ channel }) => isPaidThere(channel))
          : [];
      return places.length > 0
        ? places.map((place) => ({
            ...place,
            name: `Paid ${paidWhere(place.channel)}`,
          }))
        : [{ ...row, name: paymentName(row.paymentMethod) }];
    }),
  ...customTenders,
];

const tillPaymentNames: Readonly<Record<string, string>> = {
  CASH: "Cash",
  CARD: "Card",
  CARD_READER: "Card reader",
  GIFT_CARD: "Gift card",
};

/**
 * What the tills took, by the way each payment was made, to compare with the
 * card machine's own total and the drawers. Of an order that was paid in
 * parts, each part counts. Nothing from an older backend.
 */
export const tillTakings = ({ tillPayments = [] }: SalesCurrencyResponse) =>
  tillPayments.map((row) => ({
    ...row,
    name:
      row.tenderName ??
      tillPaymentNames[row.type ?? ""] ??
      serviceName(row.type) ??
      "Other",
  }));

/**
 * What staff took off at the tills, by who did. Nothing from an older backend.
 */
export const staffDiscounts = ({
  discountsByPerson = [],
}: SalesCurrencyResponse) =>
  discountsByPerson.map((row) => ({ ...row, name: row.name ?? "Somebody" }));

/**
 * How much of the sales tax is on orders that a delivery service was paid for.
 * Nothing when there is none, or from an older backend.
 */
const serviceTax = (
  totals: (SalesTotalsResponse & { deliveryServiceTax?: string }) | undefined,
) =>
  Number(totals?.deliveryServiceTax ?? 0) > 0
    ? totals?.deliveryServiceTax
    : undefined;

/** The same in words, for the sales tax's tile. */
export function serviceTaxWords(
  totals: SalesTotalsResponse | undefined,
  money: (amount: string) => string,
) {
  const tax = serviceTax(totals);
  return (
    tax &&
    `${money(tax)} is on Grubhub, DoorDash and Uber Eats orders. In most states these services pay it themselves.`
  );
}

/** The most orders that the backend lists one by one (KAN-491). */
const MOST_EXEMPT = 1000;

/**
 * The orders without sales tax because their buyer is exempt, with the day
 * they were placed where the location is. Nothing from an older backend.
 */
export const taxExemptOrders = (
  { taxExempt = [] }: SalesCurrencyResponse,
  zone: string | undefined,
) =>
  taxExempt.map((order) => ({
    ...order,
    day: order.placedAt ? todayIn(zone, new Date(order.placedAt)) : "",
  }));

/** Says so when there are more of them than the list has. */
export const moreExempt = ({ taxExempt = [] }: SalesCurrencyResponse) =>
  taxExempt.length >= MOST_EXEMPT
    ? "Only the newest 1,000 are listed. Choose a shorter period for the others."
    : undefined;

/** A report range the backend refused, in words. */
export const rangeRefused = (error: unknown) =>
  error instanceof ApiProblem && error.code === "REPORT_RANGE_INVALID"
    ? `The backend did not take this period. A period ends on or after its first day and is at most ${MOST_DAYS} days.`
    : undefined;

const cell = (value: string | number | undefined) => {
  const text = `${value ?? ""}`;
  // A leading =, +, - or @ would run as a formula in a spreadsheet, also
  // behind spaces, which some of them drop.
  const safe =
    /^(\s*[=+\-@]|[\t\r])/.test(text) && Number.isNaN(Number(text))
      ? `'${text}`
      : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

// Two kinds of money figure come from the backend, and each one shown says
// which it is. "Sales" are the orders' totals: food and drink, tax, tips and
// fees, before refunds. "Food and drink" is after discounts and before tax,
// tips and fees; the average order and the best sellers are counted in it.
export const SALES_WORDS = "Sales with tax and tips";
export const SALES_MEANS = "With tax, tips and fees, before refunds";
export const FOOD_WORDS = "Food and drink";
export const FOOD_MEANS = "After discounts, before tax, tips and fees";
export const TAX_WORDS = "Sales tax";
export const TAX_MEANS = "Charged on these orders, before refunds";
export const AVERAGE_MEANS = "Food and drink, before tax and tips";
const salesColumn = "Sales (with tax, tips and fees, before refunds)";
const foodColumn =
  "Food and drink (after discounts, before tax, tips and fees)";
const averageColumn = "Average order (food and drink, before tax and tips)";

/**
 * What the screen shows, as CSV: one block per currency and table, with the
 * amounts as the backend sent them.
 */
export function reportCsv(
  range: Range,
  where: string,
  currencies: readonly SalesCurrencyResponse[],
  days: readonly OrderDayResponse[] | undefined,
  zone?: string,
) {
  const rows: (string | number | undefined)[][] = [
    ["Report", `${range.from} to ${range.to}`, where],
  ];
  for (const one of currencies) {
    const { currency, totals, previous } = one;
    rows.push(
      [],
      [`Totals (${currency})`, "This period", "The period before"],
      [salesColumn, totals?.sales, previous?.sales],
      [foodColumn, totals?.foodSales, previous?.foodSales],
      ["Sales tax (before refunds)", totals?.tax, previous?.tax],
      ...(serviceTax(totals) || serviceTax(previous)
        ? [
            [
              "Part of it on delivery services' orders",
              serviceTax(totals),
              serviceTax(previous),
            ],
          ]
        : []),
      ...(Number(totals?.taxExemptSales ?? 0) > 0 ||
      Number(previous?.taxExemptSales ?? 0) > 0
        ? [
            [
              "Food and drink without sales tax (tax exempt buyers)",
              totals?.taxExemptSales,
              previous?.taxExemptSales,
            ],
          ]
        : []),
      ...(totals?.tips === undefined
        ? []
        : [["Tips (before refunds)", totals.tips, previous?.tips]]),
      ["Orders", totals?.orders, previous?.orders],
      [averageColumn, totals?.averageOrder, previous?.averageOrder],
      [
        "Orders from returning guests",
        totals?.returningGuestOrders,
        previous?.returningGuestOrders,
      ],
      ["New guests", totals?.newGuests, previous?.newGuests],
      [
        "Orders with a promo code",
        totals?.promoCodeOrders,
        previous?.promoCodeOrders,
      ],
      ["Refunded", totals?.refunded, previous?.refunded],
      ["Cancelled orders", totals?.cancelledOrders, previous?.cancelledOrders],
      [],
      [`Per day (${currency})`, "Orders", foodColumn],
      ...salesPerDay(days, currency, range).map((day) => [
        day.date,
        day.orders,
        day.foodSales,
      ]),
      [],
      [`By hour (${currency})`, "Orders", salesColumn],
      ...(one.byHour ?? [])
        .filter((hour) => (hour.orders ?? 0) > 0)
        .map((hour) => [hourName(hour.hour), hour.orders, hour.sales]),
      [],
      [`By weekday (${currency})`, "Days", "Orders", salesColumn],
      ...(one.byWeekday ?? []).map((day) => [
        weekdayLongName(day.weekday),
        day.days,
        day.orders,
        day.sales,
      ]),
      [],
      [
        `Best sellers by number (${currency})`,
        "Sold",
        foodColumn,
        "Share of food and drink",
      ],
      ...(one.topByQuantity ?? []).map((item) => [
        item.name,
        item.sold,
        item.foodSales,
        item.shareOfSales,
      ]),
      [],
      [
        `Best sellers by sales (${currency})`,
        "Sold",
        foodColumn,
        "Share of food and drink",
      ],
      ...(one.topBySales ?? []).map((item) => [
        item.name,
        item.sold,
        item.foodSales,
        item.shareOfSales,
      ]),
      [],
      [`How guests order (${currency})`, "Orders", salesColumn, averageColumn],
      ...(one.byFulfillment ?? []).map((row) => [
        fulfillmentName(row.fulfillment),
        row.orders,
        row.sales,
        row.averageOrder,
      ]),
      [],
      [`Sales by channel (${currency})`, "Orders", salesColumn, averageColumn],
      ...(one.byChannel ?? []).map((row) => [
        channelName(row.channel),
        row.orders,
        row.sales,
        row.averageOrder,
      ]),
      [],
      [`Ways to pay (${currency})`, "Orders", salesColumn, averageColumn],
      ...waysToPay(one).map((row) => [
        row.name,
        row.orders,
        row.sales,
        row.averageOrder,
      ]),
      ...(tillTakings(one).length > 0
        ? [
            [],
            [
              `What tills took (${currency})`,
              "Payments",
              "Taken with tips, before refunds",
              "Tips in it",
              "Refunded",
            ],
            ...tillTakings(one).map((row) => [
              row.name,
              row.payments,
              row.amount,
              row.tips,
              row.refunded,
            ]),
          ]
        : []),
      ...(staffDiscounts(one).length > 0
        ? [
            [],
            [
              `What staff took off (${currency})`,
              "Orders",
              "Off whole orders",
              "Off dishes",
              "Free dishes",
              "What the free dishes cost",
              "All of it",
            ],
            ...staffDiscounts(one).map((row) => [
              row.name,
              row.orders,
              row.wholeOrders,
              row.dishes,
              row.freeDishes,
              row.freeAmount,
              row.amount,
            ]),
          ]
        : []),
      ...(one.taxExempt?.length
        ? [
            [],
            [
              `Tax exempt orders (${currency})`,
              "Order",
              "Buyer",
              "Certificate number",
              foodColumn,
              "Refunded",
            ],
            ...taxExemptOrders(one, zone).map((order) => [
              order.day,
              order.orderNumber,
              order.name,
              order.number,
              order.foodSales,
              order.refunded,
            ]),
            ...(moreExempt(one) ? [[moreExempt(one)]] : []),
          ]
        : []),
    );
  }
  return `${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}

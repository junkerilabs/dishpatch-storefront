import type {
  AutomaticDiscountRequest,
  AutomaticDiscountResponse,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { formatMoney } from "@/lib/money";
import { problemText } from "../problems";
import { type Day, days } from "../rewards/campaign-rules";
import { clockWords } from "../settings/location/location-rules";
import {
  named,
  typedAmount,
  typedCount,
  typedPercent,
  type Words,
} from "./promo-rules";

// The words and checks of a discount that comes off an order by itself. The
// backend decides what an order gets; this says the terms in plain words and
// refuses a form that the backend would refuse.

export type DiscountKind = AutomaticDiscountRequest["type"];

export const discountKinds: readonly { value: DiscountKind; label: string }[] =
  [
    { value: "PERCENT_OFF", label: "Percent off" },
    { value: "AMOUNT_OFF", label: "Amount off" },
    { value: "FREE_ITEM", label: "Free item" },
    { value: "BUY_X_GET_Y", label: "Buy one, get one" },
  ];

/** How a second dish is cheaper. */
export type Deal = "FREE" | "PERCENT" | "AMOUNT";

/** A discount as it is typed. Amounts and counts stay text until checked. */
export type DiscountForm = {
  name: string;
  kind: DiscountKind;
  percentOff: string;
  amountOff: string;
  minimumSpend: string;
  maximumDiscount: string;
  freeItemId: string;
  /** Whether it is off everything, or off the chosen dishes only. */
  wholeOrder: boolean;
  itemIds: string[];
  categoryIds: string[];
  buyQuantity: string;
  getQuantity: string;
  deal: Deal;
  sameItems: boolean;
  getItemIds: string[];
  getCategoryIds: string[];
  maxPerOrder: string;
  days: Day[];
  allDay: boolean;
  startsAt: string;
  endsAt: string;
  startsOn: string;
  endsOn: string;
  onWebsite: boolean;
  onTill: boolean;
  locationIds: string[];
};

export type DiscountErrors = Partial<Record<keyof DiscountForm, string>>;

export const emptyDiscount: DiscountForm = {
  name: "",
  kind: "PERCENT_OFF",
  percentOff: "",
  amountOff: "",
  minimumSpend: "",
  maximumDiscount: "",
  freeItemId: "",
  wholeOrder: true,
  itemIds: [],
  categoryIds: [],
  buyQuantity: "1",
  getQuantity: "1",
  deal: "FREE",
  sameItems: true,
  getItemIds: [],
  getCategoryIds: [],
  maxPerOrder: "",
  days: [],
  allDay: true,
  startsAt: "",
  endsAt: "",
  startsOn: "",
  endsOn: "",
  onWebsite: true,
  onTill: true,
  locationIds: [],
};

/** A saved discount as the form shows it. */
export function discountForm(saved: AutomaticDiscountResponse): DiscountForm {
  const items = saved.itemIds ?? [];
  const categories = saved.categoryIds ?? [];
  const getItems = saved.getItemIds ?? [];
  const getCategories = saved.getCategoryIds ?? [];
  const bogo = saved.type === "BUY_X_GET_Y";
  return {
    name: saved.name ?? "",
    kind: saved.type ?? "PERCENT_OFF",
    percentOff: saved.percentOff ? String(Number(saved.percentOff)) : "",
    amountOff: saved.amountOff ?? "",
    minimumSpend: saved.minimumSpend ?? "",
    maximumDiscount: saved.maximumDiscount ?? "",
    freeItemId: saved.freeItemId ?? "",
    wholeOrder: items.length + categories.length === 0,
    itemIds: items,
    categoryIds: categories,
    buyQuantity: String(saved.buyQuantity ?? 1),
    getQuantity: String(saved.getQuantity ?? 1),
    deal:
      bogo && saved.amountOff
        ? "AMOUNT"
        : !bogo || Number(saved.percentOff) === 100
          ? "FREE"
          : "PERCENT",
    sameItems: getItems.length + getCategories.length === 0,
    getItemIds: getItems,
    getCategoryIds: getCategories,
    maxPerOrder: saved.maxPerOrder ? String(saved.maxPerOrder) : "",
    days: days
      .map(({ value }) => value)
      .filter((day) => saved.daysOfWeek?.includes(day)),
    allDay: !saved.startsAt,
    startsAt: saved.startsAt?.slice(0, 5) ?? "",
    endsAt: saved.endsAt?.slice(0, 5) ?? "",
    startsOn: saved.startsOn ?? "",
    endsOn: saved.endsOn ?? "",
    onWebsite: saved.onWebsite ?? true,
    onTill: saved.onTill ?? true,
    locationIds: saved.locationIds ?? [],
  };
}

const positive = (text: string) => {
  const amount = typedAmount(text);
  return amount && Number(amount) > 0 ? amount : undefined;
};

const upTo50 = (text: string) => {
  const count = typedCount(text);
  return count && count <= 50 ? count : undefined;
};

/** Checks the form and builds the request with only what its kind takes. */
export function checkDiscount(form: DiscountForm): {
  request?: AutomaticDiscountRequest;
  errors: DiscountErrors;
} {
  const errors: DiscountErrors = {};
  const terms: Partial<AutomaticDiscountRequest> = {};
  const name = form.name.trim();
  if (!name) errors.name = "Enter a name.";
  else if (name.length > 60) errors.name = "Use 60 characters or fewer.";

  const bogo = form.kind === "BUY_X_GET_Y";
  const percent =
    form.kind === "PERCENT_OFF" || (bogo && form.deal === "PERCENT");
  const amount = form.kind === "AMOUNT_OFF" || (bogo && form.deal === "AMOUNT");
  if (percent) {
    terms.percentOff = typedPercent(form.percentOff);
    if (!terms.percentOff) errors.percentOff = "Enter a percent, such as 10.";
  }
  if (amount) {
    terms.amountOff = positive(form.amountOff);
    if (!terms.amountOff) errors.amountOff = "Enter an amount, such as 5.00.";
  }
  const optional = (field: "minimumSpend" | "maximumDiscount") => {
    if (!form[field].trim()) return;
    terms[field] = positive(form[field]);
    if (!terms[field]) errors[field] = "Enter an amount, such as 20.00.";
  };
  if (!bogo) optional("minimumSpend");
  if (form.kind === "PERCENT_OFF") optional("maximumDiscount");

  if (form.kind === "FREE_ITEM") {
    if (form.freeItemId) terms.freeItemId = form.freeItemId;
    else errors.freeItemId = "Choose the free item.";
  } else if (bogo || !form.wholeOrder) {
    terms.itemIds = form.itemIds;
    terms.categoryIds = form.categoryIds;
    if (form.itemIds.length + form.categoryIds.length === 0)
      errors.itemIds = "Choose at least one item or category.";
  }
  if (bogo) {
    if (form.deal === "FREE") terms.percentOff = "100";
    terms.buyQuantity = upTo50(form.buyQuantity);
    if (!terms.buyQuantity) errors.buyQuantity = "Enter 1 to 50.";
    terms.getQuantity = upTo50(form.getQuantity);
    if (!terms.getQuantity) errors.getQuantity = "Enter 1 to 50.";
    if (!form.sameItems) {
      terms.getItemIds = form.getItemIds;
      terms.getCategoryIds = form.getCategoryIds;
      if (form.getItemIds.length + form.getCategoryIds.length === 0)
        errors.getItemIds = "Choose at least one item or category.";
    }
    if (form.maxPerOrder.trim()) {
      terms.maxPerOrder = upTo50(form.maxPerOrder);
      if (!terms.maxPerOrder)
        errors.maxPerOrder = "Enter 1 to 50, or leave blank.";
    }
  }

  if (!form.allDay) {
    if (!form.startsAt) errors.startsAt = "Enter a start time.";
    if (!form.endsAt) errors.endsAt = "Enter an end time.";
    else if (form.endsAt === form.startsAt)
      errors.endsAt = "Enter a different time from the start.";
    terms.startsAt = form.startsAt;
    terms.endsAt = form.endsAt;
  }
  if (form.startsOn && form.endsOn && form.endsOn < form.startsOn)
    errors.endsOn = "Choose a day after the start.";
  if (!form.onWebsite && !form.onTill)
    errors.onTill = "Choose the website, the till or both.";

  if (Object.keys(errors).length > 0) return { errors };
  return {
    errors,
    request: {
      name,
      type: form.kind,
      ...terms,
      ...(form.days.length > 0 && form.days.length < 7
        ? { daysOfWeek: form.days }
        : {}),
      ...(form.startsOn ? { startsOn: form.startsOn } : {}),
      ...(form.endsOn ? { endsOn: form.endsOn } : {}),
      onWebsite: form.onWebsite,
      onTill: form.onTill,
      locationIds: form.locationIds,
    },
  };
}

type Terms = Omit<AutomaticDiscountRequest, "name">;

const money = (amount: string | undefined, { currency }: Words) =>
  currency ? formatMoney({ amount, currency }) : (amount ?? "");

/** "Momo and Chicken curry", "all Drinks", "4 items". */
function dishes(
  items: readonly string[] | undefined,
  categories: readonly string[] | undefined,
  words: Words,
) {
  return [
    ...(categories?.length
      ? [
          `all ${named(categories, words.categoryName, "category", "categories")}`,
        ]
      : []),
    ...(items?.length ? [named(items, words.itemName, "item")] : []),
  ].join(" and ");
}

/** "10% off the order over $30.00", "Buy 1 of all Drinks, get 1 free". */
export function dealWords(terms: Terms, words: Words): string {
  const on = dishes(terms.itemIds, terms.categoryIds, words);
  const off = terms.percentOff
    ? `${Number(terms.percentOff)}% off`
    : `${money(terms.amountOff, words)} off`;
  const spend = terms.minimumSpend
    ? ` when the order is ${money(terms.minimumSpend, words)} or more`
    : "";
  const cap = terms.maximumDiscount
    ? `, up to ${money(terms.maximumDiscount, words)}`
    : "";
  switch (terms.type) {
    case "FREE_ITEM":
      return `Free ${words.itemName(terms.freeItemId ?? "") ?? "item"}${spend}`;
    case "BUY_X_GET_Y": {
      const other = dishes(terms.getItemIds, terms.getCategoryIds, words);
      const deal = Number(terms.percentOff) === 100 ? "free" : off;
      return `Buy ${terms.buyQuantity} of ${on}, get ${terms.getQuantity}${other ? ` of ${other}` : ""} ${deal}`;
    }
    case "AMOUNT_OFF":
      return on ? `${off} each of ${on}${spend}` : `${off} the order${spend}`;
    default:
      return `${off} ${on || "the order"}${cap}${spend}`;
  }
}

const dayOf = (date: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${date}T00:00:00Z`));

/** "Mon to Fri, 4 PM to 6 PM, until Jan 31, 2027", or "Always". */
export function whenWords(terms: Terms): string {
  const chosen = days.filter(({ value }) => terms.daysOfWeek?.includes(value));
  const places = chosen.map(({ value }) =>
    days.findIndex((day) => day.value === value),
  );
  const first = places[0] ?? 0;
  const inARow =
    chosen.length > 2 && places.every((place, at) => place === first + at);
  const dates =
    terms.startsOn && terms.endsOn
      ? `${dayOf(terms.startsOn)} to ${dayOf(terms.endsOn)}`
      : terms.startsOn
        ? `from ${dayOf(terms.startsOn)}`
        : terms.endsOn
          ? `until ${dayOf(terms.endsOn)}`
          : "";
  const parts = [
    inARow
      ? `${chosen[0]?.short} to ${chosen.at(-1)?.short}`
      : chosen.map(({ short }) => short).join(", "),
    terms.startsAt && terms.endsAt
      ? `${clockWords(terms.startsAt)} to ${clockWords(terms.endsAt)}`
      : "",
    dates,
  ].filter(Boolean);
  const said = parts.join(", ") || "Always";
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** "Website only, at Downtown, twice per order": what limits it. */
export function whereWords(terms: Terms, words: Words): string[] {
  return [
    ...(terms.onWebsite && terms.onTill
      ? []
      : [terms.onWebsite ? "Website only" : "Till only"]),
    ...(terms.locationIds?.length
      ? [`At ${named(terms.locationIds, words.locationName, "location")}`]
      : []),
    ...(terms.maxPerOrder ? [`Up to ${terms.maxPerOrder} per order`] : []),
  ];
}

/** What to tell the owner when the backend refuses a discount. */
export function discountProblem(error: unknown): string {
  if (error instanceof ApiProblem) {
    if (error.code === "DISCOUNT_TARGET_NOT_FOUND")
      return "An item, category or location was deleted. Choose again and save.";
    if (error.code === "DISCOUNT_TERMS_INVALID")
      return "Check the amounts, hours and dates. Up to 50 discounts can be on.";
  }
  return problemText(error);
}

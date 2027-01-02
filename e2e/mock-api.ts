// A stand-in backend with the contract's own rules: tenant, CSRF, bearer
// token, Idempotency-Key, ETag and If-Match. Node 26 runs this file as it is.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

// The Settings screen's endpoints live in their own file. Node needs the
// file's full name to load it, which the type checker does not take in an
// import line, so it is loaded by its address and given its type here.
const { guestProgram, guestRewards, resetRewards, rewardRoutes, usableValue } =
  (await import(
    new URL("./mock-rewards.ts", import.meta.url).href
  )) as typeof import("./mock-rewards");
const { customerRoutes, resetCustomers } = (await import(
  new URL("./mock-customers.ts", import.meta.url).href
)) as typeof import("./mock-customers");
const {
  guestView,
  locationRoutes,
  openedLocations,
  resetLocations,
  zoneQuote,
} = (await import(
  new URL("./mock-locations.ts", import.meta.url).href
)) as typeof import("./mock-locations");
const { acceptInvitation, resetSettings, teamSignIn, settingsRoutes } =
  (await import(
    new URL("./mock-settings.ts", import.meta.url).href
  )) as typeof import("./mock-settings");
const { printerRoutes, printerTestRoutes, resetPrinters, setPrinterProblems } =
  (await import(
    new URL("./mock-printers.ts", import.meta.url).href
  )) as typeof import("./mock-printers");
const { emailSourceRoutes, resetEmailSources } = (await import(
  new URL("./mock-email-sources.ts", import.meta.url).href
)) as typeof import("./mock-email-sources");
const { resetTenders, tenderRoutes } = (await import(
  new URL("./mock-tenders.ts", import.meta.url).href
)) as typeof import("./mock-tenders");
const { payRoutes, resetPay, seesPay } = (await import(
  new URL("./mock-pay.ts", import.meta.url).href
)) as typeof import("./mock-pay");
const { resetTime, sheetOf, timeRoutes } = (await import(
  new URL("./mock-time.ts", import.meta.url).href
)) as typeof import("./mock-time");
const { automaticEmailRoutes, birthdayTreat, resetAutomaticEmails } =
  (await import(
    new URL("./mock-automatic-emails.ts", import.meta.url).href
  )) as typeof import("./mock-automatic-emails");
const { kitchenRoutes, resetKitchen } = (await import(
  new URL("./mock-kitchen.ts", import.meta.url).href
)) as typeof import("./mock-kitchen");
const {
  endOrderEvents,
  openOrderEvents,
  orderEventsSeen,
  orderEventsTest,
  resetOrderEvents,
  tellOrderChange,
} = (await import(
  new URL("./mock-order-events.ts", import.meta.url).href
)) as typeof import("./mock-order-events");
const { paymentsRoutes, resetPayments, setAccountState } = (await import(
  new URL("./mock-payments.ts", import.meta.url).href
)) as typeof import("./mock-payments");
const {
  fillAnnouncements,
  lookChanged,
  previewOf,
  publicAnnouncements,
  resetWebsite,
  websiteRoutes,
} = (await import(
  new URL("./mock-website.ts", import.meta.url).href
)) as typeof import("./mock-website");

const { chatAgentRoutes, resetChatAgents } = (await import(
  new URL("./mock-chat-agents.ts", import.meta.url).href
)) as typeof import("./mock-chat-agents");
const { consolePage, operatorRoutes, operatorTestRoutes, resetOperators } =
  (await import(
    new URL("./mock-operators.ts", import.meta.url).href
  )) as typeof import("./mock-operators");

// The real backend takes a phone number only in its full form, and answers a
// wrong one with a rule written for programmers. So does this stand-in.
const fullPhone = /^\+[1-9][0-9]{6,14}$/;
const wrongPhone = {
  field: "phone",
  code: "Phone",
  message: "must be a valid phone number in E.164 form, such as +14155550100",
};

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;
const usd = (amount: string) => ({ amount, currency: "USD" });
const items = [
  { id: uuid(1), name: "Chicken momo", price: "12.50", available: true },
  { id: uuid(2), name: "Thukpa", price: "14.00", available: false },
];
// A dish with one choice the guest must make and extras they may add.
const thali = {
  id: uuid(3),
  name: "Thali plate",
  description: "Rice, dal and a curry of your choice.",
  price: "15.00",
  available: true,
  tags: ["Vegetarian"],
  modifierGroupIds: [uuid(30), uuid(31)],
};
const modifierGroups = [
  {
    id: uuid(30),
    name: "Curry",
    minChoices: 1,
    maxChoices: 1,
    choices: [
      { id: uuid(301), name: "Paneer", priceDelta: "0.00", available: true },
      { id: uuid(302), name: "Mushroom", priceDelta: "0.00", available: true },
      {
        id: uuid(303),
        name: "Jackfruit",
        priceDelta: "0.00",
        available: false,
      },
    ],
  },
  {
    id: uuid(31),
    name: "Extras",
    minChoices: 0,
    maxChoices: 2,
    choices: [
      {
        id: uuid(311),
        name: "Extra roti",
        priceDelta: "2.00",
        available: true,
      },
      { id: uuid(312), name: "Pickle", priceDelta: "0.00", available: true },
      { id: uuid(313), name: "Raita", priceDelta: "1.50", available: true },
    ],
  },
];
// The one postal code the test locations do not deliver to.
const outsideZip = "99999";
// Every part of an order's price, for the few orders the tests place: one
// or two momo, with or without the code MOMO10 and a 2.00 tip.
const quotes: Record<string, Record<string, string>> = {
  "1": { subtotal: "12.50", tax: "1.00", total: "13.50" },
  "1|MOMO10": {
    subtotal: "12.50",
    discount: "1.25",
    tax: "0.90",
    total: "12.15",
  },
  "1|tip": { subtotal: "12.50", tax: "1.00", tip: "2.00", total: "15.50" },
  "1|MOMO10|tip": {
    subtotal: "12.50",
    discount: "1.25",
    tax: "0.90",
    tip: "2.00",
    total: "14.15",
  },
  "2": { subtotal: "25.00", tax: "2.00", total: "27.00" },
  // Brought to the door, and with a member's reward.
  "1|delivery": {
    subtotal: "12.50",
    deliveryFee: "3.99",
    tax: "1.00",
    total: "17.49",
  },
  "1|reward": {
    subtotal: "12.50",
    discount: "3.00",
    tax: "0.76",
    total: "10.26",
  },
};
// Promo codes an owner made in the admin. MOMO10 is always there besides.
type MockCoupon = {
  id: string;
  code: string;
  type: string;
  percentOff?: string;
  amountOff?: string;
  minimumSpend?: string;
  minimumOrder?: string;
  maximumDiscount?: string;
  validFrom: string;
  validUntil?: string;
  maxUses?: number;
  usesCount: number;
  archivedAt?: string;
  version: number;
};
const seedReviews = () => [
  {
    id: uuid(70),
    body: "The momo are worth the trip.",
    reviewerName: "Pema",
    rating: 5,
    source: "GOOGLE",
    reviewedAt: "2026-10-04T18:00:00Z",
    hidden: false,
    version: 0,
  },
  {
    id: uuid(71),
    body: "Quick pickup, hot food.",
    reviewerName: "Sam",
    rating: 4,
    source: "YELP",
    reviewedAt: "2026-12-01T18:00:00Z",
    hidden: false,
    version: 0,
  },
];
let reviewList = seedReviews();
type MockDiscount = { id: string; version: number; archivedAt?: string };
let discounts: MockDiscount[] = [];
let coupons: MockCoupon[] = [];
let couponUses: {
  couponId: string;
  orderId: string;
  status: string;
  discount: { amount: number; currency: string };
  usedAt: string;
}[] = [];
const couponFor = (code: string | undefined) =>
  coupons.find((one) => one.code.toUpperCase() === code?.toUpperCase());
/** What a code takes off a subtotal, or why it cannot be used. */
function couponDiscount(coupon: MockCoupon, subtotal: number) {
  const now = Date.now();
  if (
    coupon.archivedAt ||
    now < Date.parse(coupon.validFrom) ||
    (coupon.validUntil && now > Date.parse(coupon.validUntil)) ||
    (coupon.maxUses && coupon.usesCount >= coupon.maxUses)
  )
    return "COUPON_NOT_VALID";
  if (coupon.minimumOrder && subtotal < Number(coupon.minimumOrder))
    return "COUPON_MINIMUM_ORDER";
  let off =
    coupon.type === "PERCENTAGE"
      ? Math.floor(subtotal * Number(coupon.percentOff)) / 100
      : coupon.type === "FIXED_AMOUNT" ||
          subtotal >= Number(coupon.minimumSpend ?? 0)
        ? Number(coupon.amountOff ?? 0)
        : 0;
  if (coupon.maximumDiscount)
    off = Math.min(off, Number(coupon.maximumDiscount));
  off = Math.min(off, subtotal);
  return off > 0 ? off : "COUPON_NO_DISCOUNT";
}
/** The two times a day that this backend offers. */
const offeredTime = /T(23:30|00:00):00Z$/;
function quoteFor(order: {
  lines: { quantity?: number }[];
  couponCode?: string;
  tip?: string;
  paymentMethod?: string;
  fulfillment?: string;
  delivery?: { address?: { postalCode?: string } };
  requestedTime?: string;
  rewardId?: string;
}) {
  const made = couponFor(order.couponCode);
  if (order.couponCode && order.couponCode !== "MOMO10" && !made)
    return "COUPON_NOT_FOUND";
  if (order.fulfillment === "DELIVERY") {
    if (!order.delivery?.address) return "DELIVERY_PLACE_MISSING";
    if (order.delivery.address.postalCode === outsideZip)
      return "OUTSIDE_DELIVERY_ZONES";
  }
  if (order.requestedTime && !offeredTime.test(order.requestedTime))
    return "REQUESTED_TIME_NOT_AVAILABLE";
  const key = [
    order.lines[0]?.quantity ?? 1,
    ...(order.couponCode ? [order.couponCode] : []),
    ...(order.tip ? ["tip"] : []),
    ...(order.fulfillment === "DELIVERY" ? ["delivery"] : []),
    ...(order.rewardId ? ["reward"] : []),
  ].join("|");
  let parts = quotes[key] ?? quotes["1"];
  if (made) {
    // An owner's own code: taken off the food, the tax left as it was.
    const base = quotes[String(order.lines[0]?.quantity ?? 1)] ?? quotes["1"];
    const off = couponDiscount(made, Number(base.subtotal));
    if (typeof off === "string") return off;
    parts = {
      ...base,
      discount: off.toFixed(2),
      total: (Number(base.total) - off).toFixed(2),
    };
  }
  return {
    ...(order.paymentMethod === "ONLINE"
      ? {
          creditCardSurcharge: {
            amount: "0.41",
            disclosure: "Credit cards add a 3% surcharge. Debit cards do not.",
          },
        }
      : {}),
    currency: "USD",
    discount: "0.00",
    deliveryFee: "0.00",
    restaurantFee: "0.00",
    serviceFee: "0.00",
    tip: "0.00",
    ...parts,
    // One point for each whole dollar of food.
    pointsToEarn: Math.floor(Number(parts.subtotal)),
  };
}
// What the thali costs, by whether it has the extra roti and by quantity.
const thaliTotals: Record<string, string[]> = {
  plain: ["15.00", "30.00", "45.00"],
  roti: ["17.00", "34.00", "51.00"],
};
type MockOrder = {
  id: string;
  orderNumber: string;
  guestName: string;
  /** Set when a signed-in customer placed it; a guest's order has none. */
  customerId?: string;
  status: string;
  fulfillment: string;
  payment: string;
  paymentMethod?: string;
  placedAt: string;
  total: string;
  currency: string;
  lines: object[];
  specialInstructions?: string;
  locationId: string;
  /** Set on an order for a set time. */
  requestedTime?: string;
  version: number;
};
const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();
// What one of each dish costs, and its share of the order's tax, in cents.
const unitCents: Record<string, [price: number, tax: number]> = {
  "Chicken momo": [450, 40],
  "Masala chiya": [250, 20],
};
const cents = (amount: number) => (amount / 100).toFixed(2);
const line = (quantity: number, itemName: string, choice?: string) => ({
  lineId: `${itemName}-${quantity}`,
  quantity,
  itemName,
  unitPrice: cents(unitCents[itemName]?.[0] ?? 0),
  lineTotal: cents((unitCents[itemName]?.[0] ?? 0) * quantity),
  modifiers: choice ? [{ choiceName: choice }] : [],
});
const seedOrders = (): MockOrder[] =>
  (
    [
      ["A-101", "Zoe", "PREPARING", "PICKUP", "PAID", 22],
      ["A-102", "Asha", "CONFIRMED", "PICKUP", "PAID", 2],
      ["A-103", "Milan", "A_STATUS_ADDED_LATER", "PICKUP", "PAID", 30],
      ["A-104", "Noor", "READY", "DELIVERY", "CASH_DUE", 17],
      ["A-105", "Sam", "PENDING", "DELIVERY", "AWAITING_CARD_PAYMENT", 1],
      ["A-106", "Jon", "OUT_FOR_DELIVERY", "DELIVERY", "PAID", 21],
      ["A-107", "Elena", "PICKED_UP", "PICKUP", "PAID", 50],
    ] as const
  ).map(
    ([orderNumber, guestName, status, fulfillment, payment, age], index) => ({
      id: uuid(100 + index),
      orderNumber,
      // Zoe ordered signed in; everyone else as a guest.
      guestName: guestName === "Zoe" ? "Zoe Lama" : guestName,
      ...(guestName === "Zoe" ? { customerId: uuid(60) } : {}),
      // Jon ordered in the restaurant's own app.
      channel: guestName === "Jon" ? "APP" : "WEBSITE",
      status,
      fulfillment,
      payment,
      placedAt: minutesAgo(age),
      total: "12.50",
      currency: "USD",
      lines: [line(2, "Chicken momo", "Steamed"), line(1, "Masala chiya")],
      specialInstructions:
        guestName === "Asha" ? "No peanuts, please" : undefined,
      locationId: index % 2 ? uuid(10) : uuid(9),
      version: 1,
    }),
  );
let orders = seedOrders();
const histories = new Map<string, object[]>();
const printJobs = new Map<string, object[]>();
// What the signed-in member holds, until a test says otherwise.
let memberPoints = 175;
// Refunds by order, the units given back by line, and the answers already
// given for an idempotency key.
type MockRefund = {
  id: string;
  kind: string;
  amount: string;
  currency: string;
  reason: string;
  status: string;
  failureReason?: string;
  requestedAt: string;
  source: string;
  items?: { lineId: string; units: number }[];
};
const refunds = new Map<string, MockRefund[]>();
const refundedUnits = new Map<string, Record<string, number>>();
const refundAnswers = new Map<string, MockRefund>();
// A manager gives back up to this much; more needs an owner.
const managerRefundLimit = 1000;
const cardPayment = {
  paymentId: uuid(600),
  clientSecret: "pi_e2e_secret_e2e",
  publishableKey: "pk_test_e2e",
  stripeAccount: "acct_e2e",
  amount: "13.50",
  currency: "USD",
};
const newCard = () => ({
  status: "REQUIRES_PAYMENT_METHOD",
  tokens: [] as string[],
});
let card = newCard();
/** The payment arrived: the order is paid and accepted by itself. */
function settle() {
  card.status = "SUCCEEDED";
  if (tracked) Object.assign(tracked, { payment: "PAID", status: "CONFIRMED" });
}
// The order a guest placed, as its tracking page reads it.
let tracked:
  | (Record<string, unknown> & {
      status: string;
      history: {
        from: string;
        to: string;
        changedAt: string;
        changedBy?: string;
        reason?: string;
      }[];
    })
  | undefined;

let failing: { host: string; how: "broken" | "silent" } | undefined;
let wrongLookups = 0;
let pinTries = 0;
// Two restaurants, one of them also on its own domain, and a suspended one.
const tenants: Record<string, { name: string; dish: string }> = {
  demo: { name: "Namche Kitchen", dish: "Chicken momo" },
  lotus: { name: "Lotus Thai", dish: "Pad see ew" },
  // The Table theme with the header that lies over the top photo, once with
  // a photo and once before the owner has added one.
  pasta: { name: "Pasta House", dish: "Tagliatelle al ragù" },
  pastabare: { name: "Pasta House", dish: "Tagliatelle al ragù" },
};

// Each restaurant's published design. Lotus holds things this version of the
// site does not know, as a newer backend could send.
const section = (type: string, heading: string, enabled = true) => ({
  type,
  enabled,
  heading,
});
const designs: Record<string, object> = {
  demo: {
    look: {
      theme: "HIMAL",
      header: "FLOATING",
      top: "STILL_PHOTO",
      footer: "COLUMNS",
      // The operator's pick. A themed test site names none, and gets its
      // theme's own menu layout.
      menu: "CARDS_WITH_CART",
    },
    content: {
      top: { heading: "Folded by hand, every morning", imageUrls: [] },
      sections: [
        {
          type: "MOVING_STRIP",
          enabled: true,
          items: [{ title: "Steamed to order" }, { title: "Open late" }],
        },
        {
          ...section("FEATURED_DISHES", "Most ordered"),
          // The third dish is no longer on the menu.
          items: [uuid(1), uuid(2), uuid(50)].map((menuItemId) => ({
            menuItemId,
          })),
        },
        {
          ...section("OFFER", "Momo Monday"),
          text: "A plate of momo with any soup.",
          couponCode: "MOMO10",
        },
        section("STORY", "How the kitchen started"),
        section("REWARDS", "Rewards are switched off", false),
        section("REVIEWS", "What guests say"),
        {
          ...section("QUESTIONS", "Good to know"),
          items: [{ title: "Do you deliver?", text: "Pickup only for now." }],
        },
      ],
    },
    publishedAt: "2026-12-24T15:00:00Z",
  },
  lotus: {
    look: {
      theme: "TABLE",
      header: "A_HEADER_ADDED_LATER",
      top: "STILL_PHOTO",
      footer: "SIMPLE",
      menu: "CARDS_WITH_CART",
    },
    content: {
      top: { heading: "Thai cooking, made to order", imageUrls: [] },
      sections: [
        section("A_SECTION_ADDED_LATER", "From a newer backend"),
        section("STORY", "Three generations"),
        section("REWARDS", "Lotus rewards"),
        section("LOCATIONS", "Find us"),
        // An operator's own HTML, and one whose block the design does not hold.
        { type: "HTML_BLOCK", enabled: true, blockId: uuid(801) },
        { type: "HTML_BLOCK", enabled: true, blockId: uuid(802) },
      ],
    },
    htmlBlocks: [
      {
        id: uuid(801),
        html: '<h2>Join our supper club</h2><p>One long table, <a href="/contact">once a month</a>.</p>',
        width: "PAGE_COLUMN",
        frameSources: [],
      },
    ],
  },
};
for (const [slug, imageUrls] of [
  ["pasta", ["https://photos.test/light.svg"]],
  ["pastabare", []],
] as const)
  designs[slug] = {
    look: {
      theme: "TABLE",
      header: "OVER_PHOTO",
      top: "STILL_PHOTO",
      footer: "SIMPLE",
      menu: "CARDS_WITH_CART",
    },
    content: {
      top: { heading: "Dinner worth dressing up for", imageUrls },
      sections: [section("STORY", "A dining room built around the fire")],
    },
  };
// Dish names with the letters a kitchen needs, to show a theme's fonts have them.
const accentedDishes: Record<string, string> = {
  forno: "Prosciutto e rúcola",
  comal: "Tacos de piña y jalapeño",
  saigon: "Phở bò tái nạm",
  kaito: "サーモン握り Salmon nigiri",
  tamarind: "पनीर टिक्का Paneer tikka",
  lantern: "麻婆豆腐 Mapo tofu",
};
// Not in the contract: a test restaurant in one of the themes, with the
// header and footer left to the theme, every kind of section and photos.
const longName =
  "The Old Himalayan Dumpling House and Mountain Kitchen of Springfield";
const longDish =
  "Slow-braised Kathmandu-style buffalo momo with roasted tomato and timur pepper achar";
const longText =
  "Folded by hand each morning by the same four people who have made them since the kitchen opened, steamed only when you order, and served with three sauces made in house from tomatoes, sesame and timur pepper.";
/** Sixty dishes in eight categories, some with long names and notes. */
const largeMenu = () =>
  [
    "Momo and dumplings",
    "Soups and thukpa",
    "Rice plates and thali sets",
    "From the tandoor",
    "Vegetarian and vegan favourites",
    "Sides",
    "Sweets",
    "Drinks, lassi and chiya",
  ].map((name, category) => ({
    id: uuid(700 + category),
    name,
    items: Array.from({ length: category === 0 ? 11 : 7 }, (_, index) => ({
      id: uuid(1000 + category * 20 + index),
      name:
        index % 4 === 0
          ? `${longDish} ${category + 1}.${index + 1}`
          : `${name.split(" ")[0]} dish ${index + 1}`,
      description: index % 3 === 0 ? longText : undefined,
      price: `${8 + ((category * 7 + index * 3) % 19)}.${index % 2 ? "50" : "00"}`,
      available: index % 9 !== 5,
      tags: index % 5 === 0 ? ["Vegetarian", "Spicy", "Gluten free"] : [],
    })),
  }));
// A test restaurant's photo. A "-stored" restaurant keeps its photos on the
// picture storage below, the one host the storefront's image service may
// fetch from, so they are resized. The others are at an address it leaves
// alone, which each browser test answers itself.
const photoAt = (theme: string, file: string, stored: boolean) =>
  stored
    ? `http://localhost:4010/test/pictures/${theme}-${file}.jpg`
    : `https://photos.test/${theme}-${file}.jpg`;
const storedPhoto = readFileSync(
  new URL("./pictures/kitchen.jpg", import.meta.url),
);
function themedDesign(
  theme: string,
  slug: string,
  { long = false, bare = false, stored = false, strip = false } = {},
) {
  const whole = themedDesignWith(theme, slug, stored, strip);
  if (!long && !bare) return whole;
  // Without photos, every image a section could carry is left out. With
  // long names, every heading and text runs long.
  const reshape = (value: unknown, key = ""): unknown => {
    if (Array.isArray(value))
      return key === "imageUrls" && bare
        ? []
        : value
            .map((one) => reshape(one))
            .filter(
              (one) =>
                !(
                  bare &&
                  one &&
                  typeof one === "object" &&
                  Object.keys(one).length === 0
                ),
            );
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value)
          .filter(([name]) => !(bare && name === "imageUrl"))
          .map(([name, one]) => [name, reshape(one, name)]),
      );
    if (long && typeof value === "string" && key === "heading")
      return `${value}, and everything else we would like you to know about it`;
    // As long as the backend lets an owner write them, and no longer.
    if (long && typeof value === "string" && key === "title")
      return `${value}, made the same way since the day the kitchen first opened its doors`.slice(
        0,
        200,
      );
    if (long && typeof value === "string" && key === "text")
      return `${value} ${longText}`;
    return value;
  };
  return reshape(whole) as typeof whole;
}
function themedDesignWith(
  theme: string,
  slug: string,
  stored: boolean,
  strip: boolean,
) {
  const design = designs[slug] as { content: { top: object } };
  const photo = (file: string) => photoAt(theme, file, stored);
  return {
    look: {
      theme: theme.toUpperCase(),
      top: "STILL_PHOTO",
      ...(strip ? { header: "INFO_STRIP" } : {}),
    },
    content: {
      top: {
        ...design.content.top,
        text: "Steamed, fried or in soup, and ready in about 15 minutes.",
        // The middle photo first, then the one on each side of it.
        imageUrls: [photo("top0"), photo("top1"), photo("top2")],
      },
      sections: [
        {
          ...section("FEATURED_DISHES", "Most ordered"),
          items: [uuid(1), uuid(2), uuid(3)].map((menuItemId) => ({
            menuItemId,
          })),
        },
        {
          type: "MOVING_STRIP",
          enabled: true,
          items: [
            { title: "Steamed to order" },
            { title: "Open late" },
            { title: "Sauces made in house" },
          ],
        },
        {
          ...section("DISH_SPOTLIGHTS", "House favourites"),
          items: [
            {
              menuItemId: uuid(1),
              title: "The one we are known for",
              text: "Folded by hand each morning and steamed when you order.",
            },
            {
              menuItemId: uuid(3),
              title: "A whole plate",
              text: "Rice, dal and a curry of your choice.",
            },
          ],
        },
        {
          ...section("OFFER", "Momo Monday"),
          text: "A plate of momo with any soup.",
          couponCode: "MOMO10",
          imageUrl: photo("d3"),
        },
        {
          ...section("STORY", "How the kitchen started"),
          text: "Two sisters, one steamer and a counter with six seats.",
          imageUrl: photo("story"),
        },
        {
          ...section("GALLERY", "From the kitchen"),
          items: ["g0", "g1", "g2"].map((file) => ({ imageUrl: photo(file) })),
        },
        section("REWARDS", "Every order earns points"),
        section("REVIEWS", "What guests say"),
        {
          ...section("QUESTIONS", "Good to know"),
          items: [
            { title: "Do you deliver?", text: "Pickup only for now." },
            { title: "Can I order ahead?", text: "Yes, up to a week ahead." },
          ],
        },
        section("LOCATIONS", "Find us"),
      ],
    },
    publishedAt: "2026-12-24T15:00:00Z",
  };
}
// What the demo restaurant has published, as each test starts. An owner
// publishes another on the Website screen.
const firstDemoDesign = designs.demo;
const demoDesigns = {
  get: () => designs.demo as { look: object; content: object },
  set: (design: object) => {
    designs.demo = design;
  },
};
// The draft behind the one preview link that still works.
const previewToken = "preview-token-that-still-works";
const draft = {
  look: { ...(designs.demo as { look: object }).look, theme: "CORNER" },
  content: {
    top: { heading: "A new heading, not live yet", imageUrls: [] },
    sections: [section("STORY", "A story still being written")],
  },
};
const domains: Record<string, string> = { "order.lotus.test": "lotus" };
let lastHeaders: object = {};

// Who each access token belongs to. A refresh cookie holds "slug:ROLE".
type Who = { slug: string; role: string };
const seedTokens = () =>
  new Map<string, Who>([
    ["token-1", { slug: "demo", role: "OWNER" }],
    ["token-2", { slug: "lotus", role: "OWNER" }],
  ]);
let valid = seedTokens();
let issued = 100;
let refreshes = 0;
const roleOf = (email: string) =>
  ({ manager: "MANAGER", staff: "STAFF", customer: "CUSTOMER" })[
    email.split("@")[0]
  ] ?? "OWNER";
// Safari's engine keeps no Secure cookie from http, not even on localhost.
const secure = process.env.COOKIES_OVER_HTTP === "1" ? "" : " Secure;";
const refreshCookie = (value: string, maxAge: number) =>
  `refresh_token=${value}; Path=/api/v1/auth; Max-Age=${maxAge}; HttpOnly;${secure} SameSite=Strict`;
const placed = new Map<string, { body: string; order: object }>();
const registered: string[] = [];
/** Bot check tokens that were sent: each works once. */
const checksUsed = new Set<string>();
type MockBooking = Record<string, unknown> & {
  startsAt: string;
  status: string;
};
/** Tables booked, by the link token that opens each. */
const bookings = new Map<string, MockBooking>();
const bookingKeys = new Map<string, string>();
/** Times taken since the guest read the open ones. */
const takenTimes = new Set<string>();
const dayInChicago = (offset: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(
    Date.now() + offset * 24 * 60 * 60 * 1000,
  );
/** What the owner is announcing now. A test sets it; none by default. */
let announcements: object[] = [];
// Online orders paused at a restaurant's first location, until when.
// The menu as owners and managers change it. Until someone does, the public
// menu below is served as written.
type MenuRow = {
  id: string;
  locationId?: string;
  name: string;
  description?: string;
  position?: number;
  archived: boolean;
  version: number;
};
type MenuDish = MenuRow & {
  categoryId: string;
  price: string;
  tags?: string[];
  imageUrl?: string;
  groupIds?: string[];
  availability?: string;
  soldOutUntil?: string;
};
// One location's own price and stock for a shared item, by "item:location".
type PlaceSettings = {
  price?: string;
  availability?: string;
  soldOutUntil?: string;
};
let placeSettings = new Map<string, PlaceSettings>();
// Pictures: uploads the stand-in signed, and the ones that arrived.
let uploads = new Map<string, { type: string; arrived: boolean }>();
let pictureStorage = true;
// Option groups as the admin changes them, and choices sold out at the
// first location only.
type MockChoice = {
  id: string;
  name: string;
  priceDelta: string;
  available: boolean;
  archived?: boolean;
};
type MockGroup = {
  id: string;
  locationId?: string;
  name: string;
  minChoices: number;
  maxChoices?: number | null;
  choices: MockChoice[];
  archived: boolean;
  version: number;
};
const seedGroups = (): MockGroup[] =>
  modifierGroups.map((group) => ({
    ...group,
    choices: group.choices.map((choice) => ({ ...choice })),
    archived: false,
    version: 1,
  }));
let groupList = seedGroups();
let soldOutAtFirst = new Set<string>();
/** The groups as a guest's menu lists them. */
const liveGroups = () =>
  menu.touched
    ? groupList
        .filter((group) => !group.archived)
        .map(({ id, name, minChoices, maxChoices, choices }) => ({
          id,
          name,
          minChoices,
          ...(maxChoices == null ? {} : { maxChoices }),
          choices: choices
            .filter((choice) => !choice.archived)
            .map(({ archived: _gone, ...choice }) => ({
              ...choice,
              available: choice.available && !soldOutAtFirst.has(choice.id),
            })),
        }))
    : modifierGroups;
const seedMenu = () => ({
  touched: false,
  next: 9000,
  categories: [
    { id: uuid(8), name: "Mains", position: 0, archived: false, version: 1 },
    { id: uuid(7), name: "Sets", position: 1, archived: false, version: 1 },
    { id: uuid(6), name: "Winter specials", archived: true, version: 2 },
  ] as MenuRow[],
  dishes: [
    {
      id: uuid(1),
      categoryId: uuid(8),
      name: "Chicken momo",
      price: "12.50",
      position: 0,
      archived: false,
      version: 1,
    },
    {
      id: uuid(2),
      categoryId: uuid(8),
      name: "Thukpa",
      price: "14.00",
      availability: "SOLD_OUT",
      position: 1,
      archived: false,
      version: 1,
    },
    {
      id: uuid(4),
      categoryId: uuid(8),
      name: "Yak cheese toast",
      price: "9.00",
      archived: true,
      version: 2,
    },
    {
      id: uuid(3),
      categoryId: uuid(7),
      name: "Thali plate",
      description: "Rice, dal and a curry of your choice.",
      price: "15.00",
      position: 0,
      archived: false,
      version: 1,
    },
  ] as MenuDish[],
});
let menu = seedMenu();
const inOrder = <T extends MenuRow>(rows: T[]) =>
  [...rows].sort(
    (a, b) =>
      Number(a.archived) - Number(b.archived) ||
      (a.position ?? 0) - (b.position ?? 0) ||
      a.name.localeCompare(b.name),
  );
const renumber = (rows: MenuRow[]) =>
  inOrder(rows.filter((row) => !row.archived)).forEach((row, index) => {
    row.position = index;
  });
/** What the first location's guests get for a dish. */
const stockAtFirst = (dish: MenuDish) =>
  placeSettings.get(`${dish.id}:${uuid(9)}`)?.availability ??
  dish.availability ??
  "AVAILABLE";
/** The public menu of the first location, after the admin's changes. */
function liveMenu<T extends { id: string; items: { id: string }[] }>(
  written: T[],
) {
  if (!menu.touched) return written;
  const known = new Map(
    written
      .flatMap((category) => category.items)
      .map((dish) => [dish.id, dish]),
  );
  return inOrder(
    menu.categories.filter(
      (category) =>
        !category.archived &&
        (!category.locationId || category.locationId === uuid(9)),
    ),
  ).map((category) => ({
    id: category.id,
    name: category.name,
    description: category.description,
    items: inOrder(
      menu.dishes.filter(
        (dish) =>
          dish.categoryId === category.id &&
          !dish.archived &&
          stockAtFirst(dish) !== "HIDDEN",
      ),
    ).map((dish) => ({
      ...known.get(dish.id),
      available: stockAtFirst(dish) !== "SOLD_OUT",
      ...(placeSettings.get(`${dish.id}:${uuid(9)}`)?.price
        ? { price: placeSettings.get(`${dish.id}:${uuid(9)}`)?.price }
        : {}),
      id: dish.id,
      ...(dish.version > 1 || !known.has(dish.id)
        ? {
            name: dish.name,
            price: dish.price,
            description: dish.description,
            tags: dish.tags,
            ...(dish.imageUrl ? { imageUrl: dish.imageUrl } : {}),
            ...(dish.groupIds ? { modifierGroupIds: dish.groupIds } : {}),
          }
        : {}),
      ...(placeSettings.get(`${dish.id}:${uuid(9)}`)?.price
        ? { price: placeSettings.get(`${dish.id}:${uuid(9)}`)?.price }
        : {}),
    })),
  }));
}
const pauses = new Map<string, string>();
/** Messages sent from the contact page, with the location each went to. */
const messages: object[] = [];
const resetsAsked: string[] = [];
// The signed-in customer has not confirmed their email, and the links sent.
let emailUnverified = false;
let verificationsSent = 0;

// The signed-in customer's own orders, newest first: one on its way, two
// past ones, and an older one on the next page.
const mine = (
  n: number,
  orderNumber: string,
  status: string,
  placedAt: string,
  total: string,
  lines: object[],
  fulfillment = "PICKUP",
) => ({
  id: uuid(900 + n),
  orderNumber,
  status,
  placedAt,
  total,
  currency: "USD",
  fulfillment,
  payment: "PAID",
  locationId: uuid(9),
  lines,
});
const momo = (quantity: number) => ({
  itemId: uuid(1),
  itemName: "Chicken momo",
  quantity,
  unitPrice: "12.50",
});
const customerOrders = [
  mine(1, "1042", "PREPARING", "2026-03-14T18:22:00Z", "38.34", [momo(2)]),
  mine(2, "1017", "PICKED_UP", "2026-03-10T18:00:00Z", "30.24", [
    momo(1),
    {
      itemId: uuid(3),
      itemName: "Thali plate",
      quantity: 1,
      unitPrice: "15.00",
      modifiers: [
        { choiceId: uuid(301), choiceName: "Paneer", groupName: "Curry" },
        { choiceId: uuid(311), choiceName: "Extra roti", groupName: "Extras" },
      ],
    },
  ]),
  mine(
    3,
    "0984",
    "DELIVERED",
    "2026-03-06T18:00:00Z",
    "37.80",
    [
      { itemId: uuid(2), itemName: "Thukpa", quantity: 2 },
      // Taken off the menu since.
      { itemId: uuid(98), itemName: "Jhol momo", quantity: 1 },
      momo(1),
    ],
    "DELIVERY",
  ),
  mine(4, "0951", "CANCELLED", "2026-02-21T18:00:00Z", "39.96", [momo(3)]),
];

type MockAddress = Record<string, unknown> & { id: string; version: number };
const newAccount = () => ({
  name: undefined as string | undefined,
  phone: undefined as string | undefined,
  version: 1,
  orderUpdates: true,
  marketingEmails: false,
  loyalty: "NOT_JOINED" as "NOT_JOINED" | "JOINED" | "LEFT",
  birthday: undefined as { month: number; day: number } | undefined,
  addresses: [] as MockAddress[],
  // Downtown's Stripe account keeps two cards for this customer.
  savedCards: [
    {
      id: "pm_1",
      brand: "visa",
      last4: "4242",
      expMonth: 8,
      expYear: 2034,
      isDefault: true,
    },
    {
      id: "pm_2",
      brand: "amex",
      last4: "0005",
      expMonth: 1,
      expYear: 2024,
      isDefault: false,
    },
  ],
  made: 0,
});
/** What the signed-in customer has changed on the account page. */
let account = newAccount();

createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  const { pathname } = new URL(request.url ?? "/", "http://api");
  const route = `${request.method} ${pathname.replace("/api/v1", "")}`;
  const header = (name: string) => request.headers[name]?.toString();
  const send = (status: number, data?: object, headers = {}) =>
    response
      .writeHead(status, { "Content-Type": "application/json", ...headers })
      .end(data && JSON.stringify(data));
  const refuse = (status: number, code: string, errors?: object[]) =>
    send(
      status,
      { code, status, title: code, requestId: "req-e2e", errors },
      { "Content-Type": "application/problem+json" },
    );

  if (route === "GET /health") return send(200, {});
  // Not in the contract: the picture storage's public side, a 2400 px photo
  // of 344 kB under any name.
  if (request.method === "GET" && pathname.startsWith("/test/pictures/"))
    return void response
      .writeHead(200, {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
      })
      .end(storedPhoto);
  // Not in the contract: the picture storage a browser sends a file to. It
  // is another site to the page, so it answers the browser's check first.
  if (pathname.startsWith("/test/uploads/")) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "PUT",
      "Access-Control-Allow-Headers": "content-type",
    };
    const upload = uploads.get(pathname.split("/").at(-1) ?? "");
    if (request.method === "OPTIONS") return send(204, undefined, cors);
    if (!upload || request.method !== "PUT") return send(403, {}, cors);
    if (header("content-type") !== upload.type) return send(403, {}, cors);
    upload.arrived = true;
    return send(200, {}, cors);
  }
  if (route === "POST /test/no-picture-storage") {
    pictureStorage = false;
    return send(204);
  }
  // Not in the contract: each browser test starts from the same orders.
  // Not in the contract: the backend fails for one restaurant. "broken"
  // answers 500 with a request id; "silent" drops every connection.
  if (route === "POST /test/failing") {
    const asked = JSON.parse(body);
    failing = asked.how ? { host: asked.host, how: asked.how } : undefined;
    return send(200, {});
  }
  if (route === "POST /test/reset") {
    failing = undefined;
    orders = seedOrders();
    registered.length = 0;
    messages.length = 0;
    announcements = [];
    pauses.clear();
    menu = seedMenu();
    uploads = new Map();
    placeSettings = new Map();
    coupons = [];
    resetAutomaticEmails();
    discounts = [];
    reviewList = seedReviews();
    couponUses = [];
    groupList = seedGroups();
    soldOutAtFirst = new Set();
    pictureStorage = true;
    resetPrinters();
    resetKitchen();
    resetOrderEvents();
    resetTenders();
    resetEmailSources();
    resetTime();
    resetPay();
    memberPoints = 175;
    resetRewards();
    resetSettings();
    resetWebsite();
    resetChatAgents();
    designs.demo = firstDemoDesign;
    resetLocations();
    resetCustomers();
    resetPayments();
    bookings.clear();
    bookingKeys.clear();
    takenTimes.clear();
    histories.clear();
    printJobs.clear();
    refunds.clear();
    pinTries = 0;
    refundedUnits.clear();
    refundAnswers.clear();
    placed.clear();
    card = newCard();
    tracked = undefined;
    wrongLookups = 0;
    account = newAccount();
    valid = seedTokens();
    resetOperators();
    emailUnverified = false;
    verificationsSent = 0;
    return send(204);
  }
  // Not in the contract: the customer who signs in next has an unconfirmed email.
  // Not in the contract: a location's Stripe account is put in a state.
  if (route === "POST /test/payment-account") {
    const { locationId, state } = JSON.parse(body);
    setAccountState(locationId, state);
    return send(204);
  }
  if (route === "POST /test/unverified") {
    emailUnverified = true;
    return send(204);
  }
  if (route === "GET /test/verifications-sent")
    return send(200, { sent: verificationsSent });
  // Not in the contract: a guest places an order while the kitchen watches.
  if (route === "POST /test/new-order") {
    orders.push({
      ...seedOrders()[1],
      id: uuid(150 + orders.length),
      orderNumber: `A-${150 + orders.length}`,
      guestName: "Priya",
      placedAt: minutesAgo((body && JSON.parse(body).minutesAgo) || 0),
      // A guest's note, when the test gives one.
      specialInstructions: body ? JSON.parse(body).note : undefined,
      // At the first location when the test says so.
      ...(body && JSON.parse(body).downtown ? { locationId: uuid(9) } : {}),
      // Asked for a set time, and when the kitchen should start it.
      ...(body && JSON.parse(body).requestedTime
        ? {
            requestedTime: JSON.parse(body).requestedTime,
            kitchenAt: JSON.parse(body).kitchenAt,
          }
        : {}),
    });
    tellOrderChange(orders[orders.length - 1], "PLACED");
    return send(204);
  }
  // Not in the contract: orders of earlier days that are done, newest first.
  if (route === "POST /test/past-orders") {
    const { count = 30 } = body ? JSON.parse(body) : {};
    const names = ["Asha Karki", "Jon Reyes", "Mei Tan", "Noor Haddad"];
    for (let index = 0; index < count; index++) {
      const delivery = index % 3 === 1;
      orders.push({
        ...seedOrders()[index % 2 ? 2 : 0],
        id: uuid(700 + index),
        orderNumber: `A-0${99 - index}`,
        guestName: names[index % names.length],
        customerId: undefined,
        fulfillment: delivery ? "DELIVERY" : "PICKUP",
        status:
          index % 7 === 2 ? "CANCELLED" : delivery ? "DELIVERED" : "PICKED_UP",
        payment: index % 7 === 4 ? "PARTIALLY_REFUNDED" : "PAID",
        // Four a day.
        placedAt: minutesAgo(24 * 60 + index * 6 * 60),
        locationId: uuid(9),
      });
    }
    return send(204);
  }
  // Not in the contract: a till takes cash for an order, and gives some or
  // all of it back.
  if (route === "POST /test/till-cash") {
    const { orderNumber, back } = JSON.parse(body);
    const order = orders.find((one) => one.orderNumber === orderNumber);
    if (!order) return refuse(404, "ORDER_NOT_FOUND");
    order.paymentMethod = "CASH_AT_TILL";
    order.payment = !back
      ? "PAID"
      : back === order.total
        ? "REFUNDED"
        : "PARTIALLY_REFUNDED";
    if (back)
      refunds.set(order.id, [
        {
          id: uuid(799),
          kind: back === order.total ? "FULL" : "AMOUNT",
          amount: back,
          currency: order.currency,
          reason: "An item was missing",
          status: "SUCCEEDED",
          requestedAt: new Date().toISOString(),
          source: "DISHPATCH",
        },
      ]);
    return send(204);
  }
  // Not in the contract: how many points the signed-in member holds.
  if (route === "POST /test/member-points") {
    memberPoints = JSON.parse(body).points;
    return send(204);
  }
  if (printerTestRoutes(route, body, send)) return;
  // Not in the contract: the kitchen printer runs out of paper, or is fixed.
  if (route === "POST /test/printer") {
    setPrinterProblems(JSON.parse(body).problems ?? []);
    return send(204);
  }
  // Not in the contract: the kitchen moves the guest's order on.
  // Not in the contract: the guest's order was asked for a set time.
  if (route === "POST /test/guest-order-time") {
    if (!tracked) return refuse(404, "ORDER_NOT_FOUND");
    Object.assign(tracked, { requestedTime: JSON.parse(body).requestedTime });
    return send(204);
  }
  if (route === "POST /test/guest-order") {
    if (!tracked) return refuse(404, "ORDER_NOT_FOUND");
    // A cancellation can say who did it and why, and what was refunded.
    const { status, changedBy, reason, payment, paymentMethod, refunded } =
      JSON.parse(body);
    tracked.history.push({
      from: tracked.status,
      to: status,
      changedAt: new Date().toISOString(),
      ...(changedBy ? { changedBy } : {}),
      ...(reason ? { reason } : {}),
    });
    tracked.status = status;
    if (payment) tracked.payment = payment;
    if (paymentMethod) tracked.paymentMethod = paymentMethod;
    if (refunded && tracked.totals)
      tracked.totals = { ...(tracked.totals as object), refunded };
    return send(204);
  }
  // Not in the contract: every access token runs out at once.
  if (route === "POST /test/expire-tokens") {
    valid.clear();
    // A stream lasts no longer than the token that opened it.
    endOrderEvents();
    return send(204);
  }
  // Not in the contract: the live order streams are cut off, or refused.
  if (route === "POST /test/order-events") {
    orderEventsTest(JSON.parse(body).how);
    return send(204);
  }
  if (route === "GET /test/order-events") return send(200, orderEventsSeen());
  // Not in the contract: lets a test see what the backend was sent.
  // Not in the contract: the owner publishes announcements.
  // Not in the contract: a location with as many announcements as it holds.
  // Not in the contract: the operator changes the site's look meanwhile.
  if (route === "POST /test/site-look-changed") {
    lookChanged();
    return send(204);
  }
  if (route === "POST /test/announcements-full") {
    fillAnnouncements(JSON.parse(body).locationId);
    return send(204);
  }
  if (route === "POST /test/announcements") {
    announcements = JSON.parse(body);
    return send(204);
  }
  if (route === "GET /test/orders-placed")
    return send(200, {
      count: placed.size,
      last: [...placed.values()].at(-1)?.body,
      cardTokens: card.tokens,
      registered,
      messages,
      bookings: [...bookings.values()],
    });
  if (route === "GET /test/console")
    return response
      .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
      .end(consolePage);
  if (route.includes(" /test/operator-"))
    return operatorTestRoutes(route, body, send) ?? send(404);
  if (route === "GET /test/seen")
    return send(200, { ...lastHeaders, refreshes });
  lastHeaders = request.headers;

  if (failing && header("x-tenant") === failing.host) {
    if (failing.how === "silent") return void request.socket.destroy();
    return send(
      500,
      { code: "INTERNAL_ERROR", status: 500, requestId: "req-e2e-500" },
      {
        "Content-Type": "application/problem+json",
        "X-Request-Id": "req-e2e-500",
      },
    );
  }

  // Which restaurant an address is, for a page that is no restaurant's own.
  if (route === "GET /restaurant-lookup") {
    const address =
      new URL(request.url ?? "", "http://mock").searchParams.get("address") ??
      "";
    if (address === "closed") return refuse(403, "TENANT_SUSPENDED");
    const known = tenants[domains[address] ?? address];
    return known
      ? send(200, { name: known.name })
      : refuse(404, "TENANT_NOT_FOUND");
  }

  // As the backend does: the header first, then the site's own domain.
  const asked =
    header("x-tenant") ??
    domains[(header("x-forwarded-host") ?? "").replace(/:\d+$/, "")];
  // Not in the contract: "marquee-demo" is the demo restaurant in the Marquee
  // theme, with photos and no colour of its own, to set beside the boards.
  // "-long" is the demo restaurant with long names and a large menu, and
  // "-bare" is it with no photo anywhere and a single location: the two ends
  // a theme has to hold together at (DS-83). "-stored" is the demo restaurant
  // with its photos on the picture storage (DS-86). "-strip" is it with the
  // Info strip header, which an operator can pick in any theme.
  const themed =
    /^([a-z]+)-(demo|lotus|long|bare|stored|strip|nopay|off|shut)$/.exec(
      asked ?? "",
    );
  const stored = themed?.[2] === "stored";
  const long = themed?.[2] === "long";
  const bare = themed?.[2] === "bare";
  const strip = themed?.[2] === "strip";
  // "cards" and "cardsonly" are Lotus on a backend with KAN-338: the
  // location says how to start Stripe, so the card form is on checkout.
  const cardsFirst = asked === "cards" || asked === "cardsonly";
  // "maps" is the demo restaurant with a Google Maps key in its settings.
  const withMaps = asked === "maps";
  // "nopay" is the demo restaurant taking neither cards nor cash, and
  // "himal-nopay" is it in a theme.
  const noPay = asked === "nopay" || themed?.[2] === "nopay";
  // "-off" is the demo restaurant with online orders switched off: the backend
  // calls it closed and names no next opening. "-shut" is only closed for now.
  const hours =
    themed?.[2] === "off"
      ? { openNow: false }
      : themed?.[2] === "shut"
        ? { openNow: false, nextOpening: "2026-12-26T17:00:00.000Z" }
        : undefined;
  // "guarded" is the demo restaurant with the bot check on, under the key
  // Cloudflare publishes for tests.
  const guarded = asked === "guarded";
  const slug = cardsFirst
    ? "lotus"
    : withMaps || noPay || guarded
      ? "demo"
      : themed
        ? themed[2] === "lotus"
          ? "lotus"
          : "demo"
        : asked;
  const photo = (file: string) =>
    themed && !bare ? { imageUrl: photoAt(themed[1], file, stored) } : {};
  if (!slug) return refuse(400, "TENANT_REQUIRED");
  if (slug === "closed") return refuse(403, "TENANT_SUSPENDED");
  const tenant = tenants[slug];
  if (!tenant) return refuse(404, "TENANT_NOT_FOUND");

  // An operator inside the restaurant: their own endpoints, and what the
  // backend asks of them before the restaurant's endpoints answer.
  if (
    operatorRoutes({
      route,
      slug,
      body,
      header,
      csrfOk: header("x-xsrf-token") === "csrf-1",
      send,
      refuse,
      grant: (token, at) => valid.set(token, { slug: at, role: "OWNER" }),
      revoke: (token) => valid.delete(token),
    })
  )
    return;

  if (route === "GET /client-config")
    return send(200, {
      name: long ? longName : tenant.name,
      branding: themed ? {} : { brandColor: "#c2380f" },
      features: { botProtection: guarded, customerApp: asked === "demo" },
      ...(asked === "demo"
        ? {
            app: {
              iosAppId: "AB12CD34EF.com.namchekitchen.app",
              androidPackage: "com.namchekitchen.app",
              androidCertificates: [Array(32).fill("AB").join(":")],
              playStoreUrl:
                "https://play.google.com/store/apps/details?id=com.namchekitchen.app",
            },
          }
        : {}),
      ...(withMaps ? { publicKeys: { mapsBrowserKey: "test-maps-key" } } : {}),
      ...(guarded
        ? { publicKeys: { turnstileSiteKey: "1x00000000000000000000AA" } }
        : {}),
    });
  if (route === "GET /site-design" && themed)
    return send(
      200,
      themedDesign(themed[1], slug, { long, bare, stored, strip }),
    );
  if (route === "GET /site-design")
    return send(200, designs[slug], { "Cache-Control": "max-age=60, public" });
  // A preview an owner or a manager made on the Website screen.
  const madeHere =
    slug === "demo" && route.startsWith("GET /site-design/previews/")
      ? previewOf(route.split("/").at(-1) ?? "", demoDesigns)
      : undefined;
  if (madeHere) return send(200, madeHere, { "Cache-Control": "no-store" });
  if (route.startsWith("GET /site-design/previews/"))
    return slug === "demo" && route.endsWith(`/${previewToken}`)
      ? send(200, draft, { "Cache-Control": "no-store" })
      : refuse(404, "SITE_PREVIEW_EXPIRED");
  if (route === "GET /locations")
    return send(200, {
      content: [
        {
          id: uuid(9),
          name: long
            ? "Downtown, beside the old courthouse and the farmers' market"
            : "Downtown",
          coordinates: { latitude: "39.8017", longitude: "-89.6436" },
          address: {
            line1: "214 Alder Street",
            city: "Springfield",
            region: "IL",
            postalCode: "62701",
            countryCode: "US",
          },
          timeZone: "America/Chicago",
          // A paused location is closed until the pause ends, and so is one
          // whose day is closed specially.
          ...(pauses.has(slug)
            ? { openNow: false, nextOpening: pauses.get(slug) }
            : (hours ??
              guestView(slug, uuid(9)).closed ?? {
                openNow: true,
                nextClosing: "2026-12-26T04:00:00.000Z",
              })),
        },
        ...openedLocations(slug),
        // Only the demo restaurant has a second location, until archived.
        ...(slug === "demo" && !bare && !guestView(slug, uuid(10)).gone
          ? [
              {
                id: uuid(10),
                name: "Riverside",
                coordinates: { latitude: "39.8500", longitude: "-89.6000" },
                phone: "+12175550142",
                address: {
                  line1: "40 River Road",
                  city: "Springfield",
                  region: "IL",
                  postalCode: "62701",
                  countryCode: "US",
                },
                timeZone: "America/Chicago",
                openNow: false,
                nextOpening: "2026-12-26T17:00:00.000Z",
              },
            ]
          : []),
      ],
    });
  // The demo restaurant's second location: its own short menu.
  if (route === `GET /locations/${uuid(10)}`)
    return send(200, {
      id: uuid(10),
      name: "Riverside",
      currency: "USD",
      preparationMinutes: 25,
      paymentMethods: { online: false, cashOnPickup: true },
      timeZone: "America/Chicago",
      weeklyHours: [],
    });
  if (route === `GET /locations/${uuid(10)}/menu`)
    return send(200, {
      categories: [
        {
          id: uuid(41),
          name: "Riverside plates",
          items: [
            {
              id: uuid(40),
              name: "Riverside dal bhat",
              price: "11.00",
              available: true,
            },
          ],
        },
      ],
      modifierGroups: [],
    });
  if (
    route === `GET /locations/${uuid(10)}/reviews` ||
    route === `GET /locations/${uuid(10)}/reservation-options`
  )
    return send(200, route.endsWith("reviews") ? { content: [] } : {});
  if (route === `GET /locations/${uuid(9)}`)
    return send(200, {
      id: uuid(9),
      name: "Downtown",
      currency: "USD",
      preparationMinutes: 20,
      phone: "+12175550142",
      address: {
        line1: "214 Alder Street",
        city: "Springfield",
        region: "IL",
        postalCode: "62701",
        countryCode: "US",
      },
      timeZone: "America/Chicago",
      acceptsPickup: true,
      acceptsDelivery: true,
      pickupPreparationMinutes: 20,
      deliveryPreparationMinutes: 35,
      scheduledOrders: { enabled: true, daysAhead: 2 },
      // Lotus takes cards too, with a surcharge on credit cards.
      paymentMethods: {
        online: slug === "lotus",
        cashOnPickup: !noPay,
        cashOnDelivery: !noPay,
      },
      ...(cardsFirst
        ? {
            cardPayment: {
              publishableKey: "pk_test_e2e",
              stripeAccount: "acct_e2e",
              ...(asked === "cardsonly"
                ? { allowedPaymentMethodTypes: ["card"] }
                : {}),
            },
          }
        : {}),
      tips: { enabled: true, percentages: [10, 15, 20] },
      socialLinks: { instagram: "https://instagram.example.test/demo" },
      ...hours,
      weeklyHours: guestView(slug, uuid(9)).weeklyHours,
      specialHours: guestView(slug, uuid(9)).specialHours,
    });
  if (route === "GET /loyalty/program") return send(200, guestProgram(slug));
  // Stopping offers by the link in one of them needs no sign-in (KAN-514).
  if (route === "GET /offer-emails/birthday-treat")
    return send(200, birthdayTreat());
  const offerLink =
    /^POST \/offer-emails\/links\/([^/]+)\/(stop|restart)$/.exec(route);
  if (offerLink)
    return offerLink[1] === "good-token"
      ? send(200, {
          email: "c***@demo.example",
          wanted: offerLink[2] === "restart",
        })
      : refuse(404, "NOT_FOUND");
  // Reviews of the first location: anyone reads those on the site; owners
  // and managers read the hidden ones too, add, hide, show and remove.
  if (pathname.startsWith(`/api/v1/locations/${uuid(9)}/reviews`)) {
    const asked = new URL(request.url ?? "", "http://mock").searchParams;
    const reviewId = pathname.split("/")[6];
    const staff = valid.get(
      header("authorization")?.replace("Bearer ", "") ?? "",
    );
    const mayManage = staff?.role === "OWNER" || staff?.role === "MANAGER";
    if (request.method === "GET" && !reviewId) {
      const wantsHidden = asked.get("includeHidden") === "true";
      if (wantsHidden && !mayManage) return refuse(403, "FORBIDDEN");
      const found = reviewList
        .filter((review) => wantsHidden || !review.hidden)
        .sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
      const size = Number(asked.get("size") ?? 20);
      const number = Number(asked.get("page") ?? 0);
      return send(200, {
        content: found.slice(number * size, (number + 1) * size),
        page: {
          number,
          size,
          totalElements: found.length,
          totalPages: Math.max(1, Math.ceil(found.length / size)),
        },
      });
    }
    if (!mayManage) return refuse(403, "FORBIDDEN");
    if (request.method === "POST" && !reviewId) {
      const review = {
        ...JSON.parse(body),
        id: uuid(80 + reviewList.length),
        hidden: false,
        version: 0,
      };
      reviewList.push(review);
      return send(201, review, { ETag: `"${review.version}"` });
    }
    const review = reviewList.find((one) => one.id === reviewId);
    if (!review) return refuse(404, "NOT_FOUND");
    if (request.method === "DELETE") {
      reviewList = reviewList.filter((one) => one !== review);
      return send(204);
    }
    if (request.method === "PATCH") {
      if (header("if-match") !== `"${review.version}"`)
        return refuse(412, "PRECONDITION_FAILED");
      review.hidden = Boolean(JSON.parse(body).hidden);
      review.version += 1;
    }
    return send(200, review, { ETag: `"${review.version}"` });
  }
  if (route === `GET /locations/${uuid(9)}/menu` && long)
    return send(200, { categories: largeMenu(), modifierGroups: [] });
  if (route === `GET /locations/${uuid(9)}/menu`)
    return send(200, {
      categories: liveMenu([
        {
          id: uuid(8),
          name: "Mains",
          items: [
            {
              ...items[0],
              name: (themed && accentedDishes[themed[1]]) ?? tenant.dish,
              ...photo("d0"),
            },
            { ...items[1], ...photo("d1") },
          ],
        },
        { id: uuid(7), name: "Sets", items: [{ ...thali, ...photo("d2") }] },
      ]),
      modifierGroups: liveGroups(),
    });
  if (route === "GET /auth/csrf")
    return send(204, undefined, { "Set-Cookie": "XSRF-TOKEN=csrf-1; Path=/" });

  // As the real backend: no change without the CSRF token, guests included.
  if (request.method !== "GET" && header("x-xsrf-token") !== "csrf-1")
    return refuse(403, "ACCESS_DENIED");

  if (/^GET \/locations\/[^/]+\/announcements$/.test(route))
    return send(200, [
      ...announcements,
      // What an owner or a manager published on the Website screen.
      ...publicAnnouncements(route.split("/")[2]),
    ]);
  // Only Lotus takes table bookings.
  if (route === `GET /locations/${uuid(9)}/reservation-options`)
    return send(
      200,
      slug === "lotus"
        ? {
            enabled: true,
            minPartySize: 1,
            maxPartySize: 6,
            firstDate: dayInChicago(0),
            lastDate: dayInChicago(30),
            timeZone: "America/Chicago",
          }
        : { enabled: false },
    );
  if (route === `GET /locations/${uuid(9)}/reservation-times`) {
    const asked = new URL(request.url ?? "", "http://mock").searchParams;
    const date = asked.get("date") ?? "";
    const partySize = Number(asked.get("partySize"));
    // Evening tables, in winter time there. Six guests find none.
    const times = ["23:30", "00:00", "00:30", "01:00"]
      .map((clock, index) => {
        const day = new Date(`${date}T12:00:00Z`);
        if (index > 0) day.setUTCDate(day.getUTCDate() + 1);
        return `${day.toISOString().slice(0, 10)}T${clock}:00Z`;
      })
      .filter((startsAt) => !takenTimes.has(startsAt));
    return send(200, {
      date,
      partySize,
      timeZone: "America/Chicago",
      // Closed two days from now, and full for four or more the day after.
      times:
        partySize === 6 ||
        date === dayInChicago(2) ||
        (partySize > 3 && date === dayInChicago(3))
          ? []
          : times.map((startsAt) => ({ startsAt })),
    });
  }
  if (route === `POST /locations/${uuid(9)}/reservations`) {
    const sent = JSON.parse(body);
    const key = header("idempotency-key") ?? "";
    if (!key) return refuse(400, "VALIDATION_FAILED");
    const made = (token: string) => ({
      linkToken: token,
      reservation: bookings.get(token),
    });
    if (!fullPhone.test(sent.phone ?? ""))
      return refuse(400, "VALIDATION_FAILED", [wrongPhone]);
    const before = bookingKeys.get(key);
    if (before) return send(200, made(before));
    // Someone else took the table while this guest filled in the form.
    if (sent.name === "Late Guest") {
      takenTimes.add(sent.startsAt);
      return refuse(409, "RESERVATION_TIME_UNAVAILABLE");
    }
    const token = `booking-link-${bookings.size + 1}`;
    bookings.set(token, {
      ...sent,
      id: uuid(650 + bookings.size),
      status: "BOOKED",
      cancellable: true,
      locationId: uuid(9),
      locationName: "Downtown",
      locationPhone: "+12175550100",
      timeZone: "America/Chicago",
    });
    bookingKeys.set(key, token);
    return send(201, made(token));
  }
  const bookingLink =
    /^(GET|POST) \/reservations\/links\/([^/]+)(\/cancellation)?$/.exec(route);
  if (bookingLink) {
    const found = bookings.get(bookingLink[2]);
    if (!found) return refuse(404, "NOT_FOUND");
    if (bookingLink[3])
      Object.assign(found, { status: "CANCELLED", cancellable: false });
    return send(200, found);
  }
  const contact = /^POST \/locations\/([^/]+)\/contact-messages$/.exec(route);
  if (contact) {
    const sent = JSON.parse(body);
    if (sent.name === "Too Many")
      return send(
        429,
        { code: "RATE_LIMITED", title: "Too many requests" },
        { "Retry-After": "300" },
      );
    if (sent.phone !== undefined && !fullPhone.test(sent.phone))
      return refuse(400, "VALIDATION_FAILED", [wrongPhone]);
    if (!String(sent.email).includes("."))
      return refuse(400, "VALIDATION_FAILED", [
        { field: "email", message: "Enter a full email address." },
      ]);
    messages.push({ locationId: contact[1], ...sent });
    return send(201, { id: uuid(600 + messages.length) });
  }
  if (route === `POST /locations/${uuid(9)}/cart-check`) {
    // With online orders switched off, no cart passes.
    if (themed?.[2] === "off") return refuse(409, "LOCATION_CLOSED");
    const [first] = JSON.parse(body).lines;
    const { quantity = 1 } = first;
    // A dish the admin added in this test, at the price it was given.
    const added = menu.dishes.find(
      (dish) => dish.id === first.itemId && Number(dish.id.slice(-4)) > 9000,
    );
    if (added) {
      const total = usd((Number(added.price) * quantity).toFixed(2));
      return send(200, {
        lines: [
          {
            itemId: added.id,
            itemName: added.name,
            quantity,
            lineTotal: total,
          },
        ],
        subtotal: total,
      });
    }
    if (first.itemId === thali.id) {
      const choices: string[] = first.choiceIds ?? [];
      if (!choices.some((id) => [uuid(301), uuid(302)].includes(id)))
        return refuse(422, "MODIFIER_REQUIRED");
      const kind = choices.includes(uuid(311)) ? "roti" : "plain";
      const total = usd(thaliTotals[kind][quantity - 1] ?? "0.00");
      return send(200, {
        lines: [
          {
            itemId: thali.id,
            itemName: thali.name,
            quantity,
            lineTotal: total,
          },
        ],
        subtotal: total,
      });
    }
    const total = usd(["12.50", "25.00"][quantity - 1] ?? "0.00");
    const [{ id: itemId, name: itemName }] = items;
    return send(200, {
      lines: [{ itemId, itemName, quantity, lineTotal: total }],
      subtotal: total,
    });
  }
  if (route === `POST /locations/${uuid(9)}/delivery-check`)
    return send(
      200,
      // Zones a test has changed answer for themselves.
      zoneQuote(slug) ??
        (JSON.parse(body).address?.postalCode === outsideZip
          ? { deliverable: false, reason: "OUTSIDE_DELIVERY_ZONES" }
          : {
              deliverable: true,
              deliveryFee: usd("3.99"),
              minOrderAmount: usd("10.00"),
            }),
    );
  // Two times a day, the same on every day asked for.
  if (route === `GET /locations/${uuid(9)}/order-times`) {
    const asked = new URL(request.url ?? "", "http://mock").searchParams;
    const date = asked.get("date") ?? new Date().toISOString().slice(0, 10);
    const next = new Date(`${date}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    return send(200, {
      date,
      // As many days ahead as the location says it takes.
      lastDate: dayInChicago(2),
      timeZone: "America/Chicago",
      // 5:30 pm and 6:00 pm in Chicago in winter, an hour later in summer.
      // None on the last day.
      times:
        date >= dayInChicago(2)
          ? []
          : [
              `${date}T23:30:00Z`,
              `${next.toISOString().slice(0, 10)}T00:00:00Z`,
            ],
    });
  }
  // As the real backend: orders and bookings come from customers and guests,
  // never from someone signed in to work here.
  if (
    /^POST \/locations\/[^/]+\/(order-quotes|orders|reservations)$/.test(
      route,
    ) &&
    (valid.get(header("authorization")?.replace("Bearer ", "") ?? "")?.role ??
      "CUSTOMER") !== "CUSTOMER"
  )
    return refuse(403, "ACCESS_DENIED");
  if (route === `POST /locations/${uuid(9)}/order-quotes`) {
    const quoted = quoteFor(JSON.parse(body));
    return typeof quoted === "string" ? refuse(422, quoted) : send(200, quoted);
  }
  if (route === `POST /locations/${uuid(9)}/orders`) {
    const key = header("idempotency-key");
    if (!key) return refuse(400, "IDEMPOTENCY_KEY_REQUIRED");
    const earlier = placed.get(key);
    if (earlier)
      return earlier.body === body
        ? send(201, earlier.order, { "Idempotent-Replayed": "true" })
        : refuse(422, "IDEMPOTENCY_KEY_REUSED");
    const sent = JSON.parse(body);
    // A signed-in customer's order carries no guest details.
    if (sent.guest && !fullPhone.test(sent.guest.phone))
      return refuse(400, "VALIDATION_FAILED", [
        {
          field: "guest.phone",
          code: "Pattern",
          message: 'must match "\\+[1-9][0-9]{6,14}"',
        },
      ]);
    const totals = quoteFor(JSON.parse(body));
    const online = JSON.parse(body).paymentMethod === "ONLINE";
    const order = {
      id: uuid(500),
      orderNumber: "A-200",
      payment: online ? "AWAITING_CARD_PAYMENT" : "CASH_DUE",
      guestToken: "link-200",
      ...(typeof totals === "string"
        ? {}
        : {
            totals:
              // Not in the contract: a price that moved between the quote
              // and the order, for the test of that.
              sent.specialInstructions === "The price moves"
                ? { ...totals, total: "14.91" }
                : totals,
          }),
    };
    const usedCode = couponFor(sent.couponCode);
    if (usedCode && typeof totals !== "string") {
      usedCode.usesCount += 1;
      couponUses.unshift({
        couponId: usedCode.id,
        orderId: order.id,
        status: online ? "RESERVED" : "USED",
        discount: { amount: Number(totals.discount), currency: "USD" },
        usedAt: new Date().toISOString(),
      });
    }
    placed.set(key, { body, order });
    // Each order has a payment of its own.
    card.status = "REQUIRES_PAYMENT_METHOD";
    tracked = {
      ...order,
      guestToken: undefined,
      status: online ? "PENDING" : "CONFIRMED",
      fulfillment: sent.fulfillment ?? "PICKUP",
      ...(sent.guest ? { guest: sent.guest } : {}),
      placedAt: new Date().toISOString(),
      lines: [
        {
          lineId: "line-1",
          quantity: JSON.parse(body).lines[0]?.quantity ?? 1,
          itemName: tenant.dish,
          lineTotal: (order.totals as Record<string, string> | undefined)
            ?.subtotal,
          modifiers: [],
        },
      ],
      history: [],
    };
    return send(201, order);
  }

  // A guest's order, by its number and email. Any wrong pair gets the same
  // answer, and the fourth wrong try in a row is told to wait.
  if (route === "POST /orders/lookup") {
    const sent = JSON.parse(body);
    const guest = tracked?.guest as { email?: string } | undefined;
    const right =
      tracked &&
      sent.orderNumber === tracked.orderNumber &&
      sent.email?.toLowerCase() === guest?.email?.toLowerCase();
    if (right) {
      wrongLookups = 0;
      return send(200, { ...tracked, guestToken: "link-200" });
    }
    if (++wrongLookups > 3)
      return send(
        429,
        { code: "RATE_LIMITED", status: 429, requestId: "req-e2e" },
        { "Content-Type": "application/problem+json", "Retry-After": "120" },
      );
    return refuse(404, "ORDER_NOT_FOUND");
  }
  // A guest's order, by its link. Not in the contract: a test moves it on.
  if (route === "GET /orders/lookup/link-200") {
    // By now the bank has approved the extra check, as Stripe would report.
    if (card.status === "REQUIRES_ACTION") settle();
    return tracked ? send(200, tracked) : refuse(404, "ORDER_NOT_FOUND");
  }
  if (route.startsWith("GET /orders/lookup/"))
    return refuse(404, "ORDER_NOT_FOUND");
  // A guest's card payment, by the order's link. The card "number" a test
  // types into the stand-in for Stripe's field picks what the bank answers.
  if (route === "POST /orders/lookup/link-200/payment") {
    if (card.status === "SUCCEEDED") return refuse(409, "ORDER_ALREADY_PAID");
    // The bank answers after the page has asked once more.
    if (card.status === "PROCESSING") settle();
    return send(200, { ...cardPayment, status: card.status });
  }
  if (route === "POST /orders/lookup/link-200/payment/confirmation") {
    const { confirmationToken } = JSON.parse(body);
    // A payment that takes cards alone is finished by the backend: after
    // the bank's check, the same token is sent once more.
    if (
      card.status === "REQUIRES_ACTION" &&
      confirmationToken === "ctoken_bankagain"
    ) {
      card.tokens.push(confirmationToken);
      settle();
      return send(200, { ...cardPayment, status: card.status });
    }
    if (card.status !== "REQUIRES_PAYMENT_METHOD")
      return refuse(409, "PAYMENT_IN_PROGRESS");
    card.tokens.push(confirmationToken);
    if (confirmationToken === "ctoken_declined")
      return refuse(422, "PAYMENT_CARD_REFUSED");
    card.status =
      confirmationToken === "ctoken_bank" ||
      confirmationToken === "ctoken_bankagain"
        ? "REQUIRES_ACTION"
        : confirmationToken === "ctoken_slow"
          ? "PROCESSING"
          : "SUCCEEDED";
    if (card.status === "SUCCEEDED") settle();
    return send(200, {
      ...cardPayment,
      status: card.status,
      // A credit card: the surcharge is in what was charged.
      amount: "13.91",
    });
  }

  const csrfOk = header("x-xsrf-token") === "csrf-1";
  const cookie = /refresh_token=([^;]+)/.exec(header("cookie") ?? "")?.[1];
  const issue = (who: Who) => {
    const token = `token-${++issued}`;
    valid.set(token, who);
    return send(
      200,
      { accessToken: token, tokenType: "Bearer" },
      { "Set-Cookie": refreshCookie(`${who.slug}:${who.role}`, 3600) },
    );
  };
  // The bot check comes before the request is read. A token is good for one
  // try, on the form it was made on.
  const checkRefused = (action: string) => {
    if (!guarded) return undefined;
    const token = header("x-turnstile-token");
    if (!token) return "TURNSTILE_REQUIRED";
    // A check that names no form ("any") is taken on every form.
    const madeHere = [action, "any"].some((on) => token.startsWith(`${on}-`));
    if (checksUsed.has(token) || !madeHere) return "TURNSTILE_FAILED";
    checksUsed.add(token);
    return undefined;
  };
  if (route === "POST /auth/login") {
    if (!csrfOk) return refuse(403, "FORBIDDEN");
    const unchecked = checkRefused("sign-in");
    if (unchecked) return refuse(400, unchecked);
    const { email, password } = JSON.parse(body);
    if (password === "too-many")
      return send(
        429,
        { code: "RATE_LIMITED", title: "Too many requests" },
        { "Retry-After": "120" },
      );
    // Someone who accepted an invitation in a test signs in with the password
    // they chose and the role they were given. A disabled account stays out.
    const invited = teamSignIn(slug, email, password);
    if (invited === "REFUSED" || (!invited && password !== "right"))
      return refuse(401, "INVALID_CREDENTIALS");
    // This account has a second step: its app shows 123456, and it kept one
    // recovery code.
    if (String(email).startsWith("twostep@")) {
      const { code } = JSON.parse(body);
      if (!code) return refuse(403, "SECOND_FACTOR_REQUIRED");
      if (code !== "123456" && code !== "k7m2-p9xq-4tzw")
        return refuse(422, "INVALID_SECOND_FACTOR_CODE");
    }
    return issue({ slug, role: invited ?? roleOf(email) });
  }
  if (route === "POST /auth/register") {
    const unchecked = checkRefused("sign-up");
    if (unchecked) return refuse(400, unchecked);
    const sent = JSON.parse(body);
    if (String(sent.password).length < 8)
      return refuse(400, "PASSWORD_TOO_SHORT");
    // The same answer for a new address and one already in use.
    registered.push(sent.email);
    return send(202);
  }
  if (route === "POST /auth/password/forgot") {
    if (!csrfOk) return refuse(403, "FORBIDDEN");
    const unchecked = checkRefused("password-forgot");
    if (unchecked) return refuse(400, unchecked);
    resetsAsked.push(`${slug}:${JSON.parse(body).email}`);
    return send(202, undefined);
  }
  if (route === "POST /auth/password/reset") {
    if (!csrfOk) return refuse(403, "FORBIDDEN");
    const { token, password } = JSON.parse(body);
    return token === "good-token" || acceptInvitation(slug, token, password)
      ? send(204, undefined)
      : refuse(422, "INVALID_RESET_TOKEN");
  }
  // The link in a confirmation email: for a new account, or a changed email.
  if (
    route === "POST /auth/email/verify" ||
    route === "POST /auth/email/confirm"
  ) {
    if (!csrfOk) return refuse(403, "FORBIDDEN");
    const { token } = JSON.parse(body);
    if (token === "busy")
      return send(
        429,
        { code: "RATE_LIMITED", status: 429, title: "RATE_LIMITED" },
        { "Content-Type": "application/problem+json", "Retry-After": "120" },
      );
    if (token !== "good-token") return refuse(422, "INVALID_TOKEN");
    if (route.endsWith("verify")) emailUnverified = false;
    return send(204, undefined);
  }
  if (route === "POST /auth/refresh") {
    if (!csrfOk) return refuse(403, "FORBIDDEN");
    const [cookieSlug, role] = (cookie ?? "").split(":");
    if (cookieSlug !== slug || !role) return refuse(401, "UNAUTHENTICATED");
    refreshes += 1;
    // Slow enough that a second tab asks while the first is still waiting.
    await new Promise((resolve) => setTimeout(resolve, 150));
    return issue({ slug, role });
  }
  if (route === "POST /auth/logout" || route === "POST /auth/logout-all") {
    if (!csrfOk) return refuse(403, "FORBIDDEN");
    return send(204, undefined, { "Set-Cookie": refreshCookie("", 0) });
  }

  const who = valid.get(header("authorization")?.replace("Bearer ", "") ?? "");
  if (!who) return refuse(401, "UNAUTHENTICATED");
  if (who.slug !== slug) return refuse(403, "TENANT_MISMATCH");
  const me = () => ({
    id: `${slug}-${who.role}`,
    name:
      account.name ?? `Demo ${who.role[0]}${who.role.slice(1).toLowerCase()}`,
    email: `${who.role.toLowerCase()}@${slug}.example`,
    phone: account.phone,
    emailVerified: !emailUnverified,
    roles: [who.role],
    seesPay: seesPay(slug, who.role),
  });
  if (route === "PATCH /me") {
    if (header("if-match") !== `"${account.version}"`)
      return refuse(412, "PRECONDITION_FAILED");
    // As on the backend: what is left out is kept, and null takes it away.
    const { name = account.name, phone = account.phone } = JSON.parse(body);
    if (phone && !fullPhone.test(phone))
      return refuse(400, "VALIDATION_FAILED", [wrongPhone]);
    account.name = name;
    account.phone = phone ?? undefined;
    account.version += 1;
    return send(200, me(), { ETag: `"${account.version}"` });
  }
  if (route === "POST /me/email/verification") {
    verificationsSent += 1;
    return send(202);
  }
  if (route === "POST /me/email")
    return JSON.parse(body).currentPassword === "right"
      ? send(202)
      : refuse(422, "CURRENT_PASSWORD_INCORRECT");
  if (route === "POST /auth/password/change") {
    const sent = JSON.parse(body);
    if (sent.currentPassword !== "right")
      return refuse(422, "CURRENT_PASSWORD_INCORRECT");
    if (String(sent.newPassword).length < 8)
      return refuse(400, "PASSWORD_TOO_SHORT");
    return issue(who);
  }
  // The PIN for the restaurant's tills. The backend says no to one that is
  // easy to guess or someone else's, and after five tries in an hour.
  if (route === "PUT /me/pin") {
    if (who.role === "CUSTOMER") return refuse(403, "FORBIDDEN");
    const { pin } = JSON.parse(body);
    if (!/^[0-9]{4,6}$/.test(pin)) return refuse(400, "VALIDATION_FAILED");
    if (++pinTries > 5)
      return send(
        429,
        { code: "RATE_LIMITED", status: 429, requestId: "req-e2e" },
        { "Content-Type": "application/problem+json", "Retry-After": "3000" },
      );
    return pin === "1234" ? refuse(422, "PIN_NOT_ACCEPTED") : send(204);
  }
  // A customer's own things. Staff accounts have none, as on the backend.
  if (
    who.role !== "CUSTOMER" &&
    /^\/api\/v1\/(me\/(addresses|email-preferences)|loyalty\/me)(\/|$)/.test(
      pathname,
    )
  )
    return refuse(403, "FORBIDDEN");
  if (route === "GET /me/email-preferences")
    return send(200, {
      orderUpdates: account.orderUpdates,
      marketingEmails: account.marketingEmails,
    });
  if (route === "PUT /me/email-preferences") {
    const choice = JSON.parse(body);
    account.orderUpdates = choice.orderUpdates;
    account.marketingEmails = choice.marketingEmails ?? account.marketingEmails;
    return send(200, {
      orderUpdates: account.orderUpdates,
      marketingEmails: account.marketingEmails,
    });
  }
  const programOn = guestProgram(slug).enabled;
  const standing = () => ({
    programEnabled: programOn,
    status: account.loyalty,
    balance: account.loyalty === "NOT_JOINED" ? 0 : memberPoints,
    // The backend's own figure for what can be used now (KAN-342).
    balanceValue: usableValue(
      slug,
      account.loyalty === "NOT_JOINED" ? 0 : memberPoints,
    ),
    lifetimePoints: 375,
    qualifyingPoints: 175,
    pointsOwed: 0,
    tier: { id: uuid(801), name: "Silver", benefits: "Free tea on Sundays" },
    nextTier: { id: uuid(802), name: "Gold", minPoints: 200, pointsNeeded: 25 },
    expiresAt: "2027-03-14T12:00:00Z",
    leftAt: account.loyalty === "LEFT" ? "2026-03-20T12:00:00Z" : undefined,
    birthMonth: account.birthday?.month,
    birthDay: account.birthday?.day,
  });
  if (route === "GET /loyalty/me") return send(200, standing());
  if (route === "POST /loyalty/me/join" || route === "POST /loyalty/me/leave") {
    if (!programOn) return refuse(422, "LOYALTY_PROGRAM_OFF");
    account.loyalty = route.endsWith("join") ? "JOINED" : "LEFT";
    return send(200, standing());
  }
  if (route === "PUT /loyalty/me/birthday") {
    account.birthday = JSON.parse(body);
    return send(200, standing());
  }
  if (route === "GET /loyalty/me/rewards")
    return send(200, {
      programEnabled: programOn,
      status: account.loyalty,
      balance: memberPoints,
      rewards:
        account.loyalty === "JOINED" ? guestRewards(slug, memberPoints) : [],
    });
  if (route === "GET /loyalty/me/transactions") {
    const older =
      new URL(request.url ?? "", "http://mock").searchParams.get("cursor") ===
      "older";
    const row = (n: number, type: string, points: number, after: number) => ({
      id: uuid(820 + n),
      type,
      points,
      balanceAfter: after,
      createdAt: `2026-03-${10 + n}T18:00:00Z`,
    });
    return send(
      200,
      older
        ? { transactions: [row(0, "SIGNUP_BONUS", 50, 50)] }
        : {
            transactions: [
              row(4, "EARN_REVERSAL", -22, 175),
              row(3, "REDEEM_REVERSAL", 200, 197),
              row(2, "REDEEM", -200, -3),
              row(1, "EARN", 147, 197),
            ],
            nextCursor: "older",
          },
    );
  }
  const cardPath =
    /^\/locations\/([^/]+)\/saved-cards(?:\/(\w+))?(\/default)?$/.exec(
      pathname.replace("/api/v1", ""),
    );
  if (cardPath && who.role === "CUSTOMER") {
    const [, place, card, choose] = cardPath;
    if (request.method === "GET")
      return send(200, place === uuid(9) ? account.savedCards : []);
    if (request.method === "POST" && card === "session")
      return send(200, {
        customerSessionClientSecret: "cuss_secret_e2e",
        expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      });
    if (request.method === "POST" && card === "setup") {
      // The card itself goes from the browser to Stripe, and is there when
      // the list is read again.
      account.savedCards = [
        {
          id: `pm_e2e_${++account.made}`,
          brand: "mastercard",
          last4: "4444",
          expMonth: 4,
          expYear: 2035,
          isDefault: false,
        },
        ...account.savedCards,
      ];
      return send(200, {
        clientSecret: "seti_e2e_secret",
        publishableKey: "pk_test_e2e",
        stripeAccount: "acct_e2e",
      });
    }
    if (!account.savedCards.some(({ id }) => id === card))
      return refuse(404, "NOT_FOUND");
    if (choose) {
      for (const one of account.savedCards) one.isDefault = one.id === card;
      return send(204);
    }
    account.savedCards = account.savedCards.filter(({ id }) => id !== card);
    return send(204);
  }
  if (pathname.startsWith("/api/v1/me/addresses")) {
    const id = pathname.split("/")[5];
    const found = account.addresses.find((address) => address.id === id);
    const shown = ({ version: _, ...address }: MockAddress) => address;
    const tag = (address: MockAddress) => ({ ETag: `"${address.version}"` });
    const keep = (address: MockAddress) => {
      if (address.isDefault)
        for (const other of account.addresses)
          if (other !== address) other.isDefault = false;
      return address;
    };
    if (request.method === "GET" && !id)
      return send(200, {
        content: account.addresses.map(shown),
        page: { totalElements: account.addresses.length },
      });
    if (request.method === "POST") {
      const made = keep({
        ...JSON.parse(body),
        id: uuid(700 + ++account.made),
        version: 1,
      });
      account.addresses.push(made);
      return send(201, shown(made), tag(made));
    }
    if (!found) return refuse(404, "NOT_FOUND");
    if (request.method === "GET") return send(200, shown(found), tag(found));
    if (request.method === "PUT") {
      if (header("if-match") !== `"${found.version}"`)
        return refuse(412, "PRECONDITION_FAILED");
      Object.assign(found, JSON.parse(body), { version: found.version + 1 });
      keep(found);
      return send(200, shown(found), tag(found));
    }
    if (request.method === "DELETE") {
      account.addresses = account.addresses.filter((one) => one !== found);
      return send(204);
    }
  }
  if (route === "GET /me")
    return send(
      200,
      {
        ...me(),
        // The manager works at both locations, staff at one, as the backend
        // would say. An owner's list is empty: an owner has them all.
        managedLocationIds:
          who.role === "MANAGER"
            ? [uuid(9), uuid(10)]
            : who.role === "STAFF"
              ? [uuid(9)]
              : [],
      },
      { ETag: `"${account.version}"` },
    );
  if (who.role === "CUSTOMER" && route === "GET /orders") {
    const older =
      new URL(request.url ?? "", "http://mock").searchParams.get("cursor") ===
      "older";
    return send(200, {
      orders: older ? customerOrders.slice(3) : customerOrders.slice(0, 3),
      nextCursor: older ? undefined : "older",
    });
  }
  if (who.role === "CUSTOMER" && request.method === "GET") {
    const own = customerOrders.find(
      (order) => route === `GET /orders/${order.id}`,
    );
    if (own)
      return send(200, {
        ...own,
        totals: {
          currency: "USD",
          subtotal: "28.00",
          tax: "2.24",
          total: own.total,
        },
        history: [],
      });
  }
  if (who.role === "CUSTOMER") return refuse(403, "FORBIDDEN");
  // The rewards program: its settings, numbers, rewards and tiers.
  if (
    rewardRoutes({
      route,
      method: request.method,
      body,
      slug: who.slug,
      role: who.role,
      search: new URL(request.url ?? "", "http://mock").searchParams,
      header,
      send,
      refuse,
    })
  )
    return;
  // Customers: the list, one guest, the export and a guest's account.
  if (
    customerRoutes({
      route,
      method: request.method,
      body,
      slug: who.slug,
      role: who.role,
      search: new URL(request.url ?? "", "http://mock").searchParams,
      header,
      send,
      refuse,
    })
  )
    return;
  // Website: the brand, and each location's pop-ups and bar.
  if (
    websiteRoutes(
      {
        route,
        method: request.method,
        body,
        slug: who.slug,
        role: who.role,
        search: new URL(request.url ?? "", "http://mock").searchParams,
        header,
        send,
        refuse,
      },
      { available: () => pictureStorage, uploads: () => uploads },
      demoDesigns,
    )
  )
    return;
  // Settings: order emails, fees, plans, the team's names, the activity log.
  const call = {
    route,
    method: request.method,
    body,
    slug: who.slug,
    role: who.role,
    search: new URL(request.url ?? "", "http://mock").searchParams,
    header,
    send,
    refuse,
  };
  if (settingsRoutes(call)) return;
  // Chat apps that read the restaurant.
  if (chatAgentRoutes(call)) return;
  // Printers: the list, adding one, its code, test pages and print settings.
  if (printerRoutes(call)) return;
  // The kitchen's stations and late times, and the devices paired to it.
  if (kitchenRoutes(call)) return;
  if (tenderRoutes(call)) return;
  if (emailSourceRoutes(call)) return;
  if (timeRoutes(call)) return;
  // Hourly pay and the labor cost, for an owner or a manager they allow.
  if (payRoutes(call, sheetOf)) return;
  if (automaticEmailRoutes(call)) return;
  // Payments: the Stripe account, payouts, refunds and flagged payments.
  if (paymentsRoutes(call)) return;
  // Discounts without a code, for owners only. Orders here get none.
  if (pathname.replace("/api/v1", "").startsWith("/automatic-discounts")) {
    if (who.role !== "OWNER") return refuse(403, "FORBIDDEN");
    const [, , id, action] = route.split(" ")[1].split("/");
    if (!id && request.method === "GET") {
      const off =
        new URL(request.url ?? "", "http://mock").searchParams.get(
          "archived",
        ) === "true";
      const content = discounts.filter(
        (one) => Boolean(one.archivedAt) === off,
      );
      return send(200, {
        content,
        page: {
          number: 0,
          size: 20,
          totalElements: content.length,
          totalPages: 1,
        },
      });
    }
    if (!id) {
      const made: MockDiscount = {
        ...JSON.parse(body),
        id: uuid(760 + discounts.length),
        version: 0,
      };
      discounts.push(made);
      return send(201, made, { ETag: `"${made.version}"` });
    }
    const discount = discounts.find((one) => one.id === id);
    if (!discount) return refuse(404, "NOT_FOUND");
    if (request.method !== "GET") {
      if (header("if-match") !== `"${discount.version}"`)
        return refuse(412, "PRECONDITION_FAILED");
      if (request.method === "PUT") Object.assign(discount, JSON.parse(body));
      else
        discount.archivedAt =
          action === "archive" ? new Date().toISOString() : undefined;
      discount.version += 1;
    }
    return send(200, discount, { ETag: `"${discount.version}"` });
  }
  // Promo codes, for owners only.
  if (pathname.replace("/api/v1", "").startsWith("/coupons")) {
    if (who.role !== "OWNER") return refuse(403, "FORBIDDEN");
    const asked = new URL(request.url ?? "", "http://mock").searchParams;
    const sent = body ? JSON.parse(body) : {};
    const [, , id, action, more] = route.split(" ")[1].split("/");
    if (!id && request.method === "GET") {
      const archived = asked.get("archived") === "true";
      const content = coupons
        .filter((one) => Boolean(one.archivedAt) === archived)
        .sort((a, b) => a.code.localeCompare(b.code));
      return send(200, {
        content,
        page: {
          number: 0,
          size: 20,
          totalElements: content.length,
          totalPages: 1,
        },
      });
    }
    const taken = (code: string, but?: string) =>
      coupons.some(
        (one) =>
          one.id !== but && one.code.toUpperCase() === code.toUpperCase(),
      ) || code.toUpperCase() === "MOMO10";
    if (!id && request.method === "POST") {
      if (taken(sent.code)) return refuse(409, "COUPON_CODE_TAKEN");
      const coupon = {
        ...sent,
        id: uuid(700 + coupons.length),
        usesCount: 0,
        version: 0,
      };
      coupons.push(coupon);
      return send(201, coupon, { ETag: `"${coupon.version}"` });
    }
    const coupon = coupons.find((one) => one.id === id);
    if (!coupon) return refuse(404, "NOT_FOUND");
    const mine = couponUses.filter((use) => use.couponId === id);
    if (action === "stats") {
      const used = mine.filter((use) => use.status === "USED");
      return send(200, {
        held: mine.filter((use) => use.status === "RESERVED").length,
        used: used.length,
        released: 0,
        discounts: used.length
          ? [
              {
                amount: used.reduce((sum, use) => sum + use.discount.amount, 0),
                currency: "USD",
              },
            ]
          : [],
      });
    }
    if (action === "uses" && more === "export")
      return response
        .writeHead(200, {
          "Content-Type": "text/csv",
          "Content-Disposition": `attachment; filename="coupon-${id}-uses.csv"`,
        })
        .end(
          [
            "used_at,order_id,customer_id,status,discount,currency",
            ...mine.map((use) =>
              [
                use.usedAt,
                use.orderId,
                "",
                use.status,
                use.discount.amount.toFixed(2),
                use.discount.currency,
              ].join(","),
            ),
          ].join("\n"),
        );
    if (action === "uses") return send(200, { content: mine });
    if (request.method === "GET")
      return send(200, coupon, { ETag: `"${coupon.version}"` });
    if (header("if-match") !== `"${coupon.version}"`)
      return refuse(412, "PRECONDITION_FAILED");
    if (request.method === "PUT") {
      if (taken(sent.code, coupon.id)) return refuse(409, "COUPON_CODE_TAKEN");
      // A replacement: what is left out is gone.
      for (const key of Object.keys(coupon))
        if (!["id", "usesCount", "version", "archivedAt"].includes(key))
          delete (coupon as Record<string, unknown>)[key];
      Object.assign(coupon, sent);
    } else if (action === "archive")
      coupon.archivedAt = new Date().toISOString();
    else if (action === "restore") coupon.archivedAt = undefined;
    else return refuse(404, "NOT_FOUND");
    coupon.version += 1;
    return send(200, coupon, { ETag: `"${coupon.version}"` });
  }
  // The menu, for owners and managers. Only an owner changes the shared part.
  if (pathname.replace("/api/v1", "").startsWith("/menu/")) {
    if (who.role === "STAFF") return refuse(403, "FORBIDDEN");
    const asked = new URL(request.url ?? "", "http://mock").searchParams;
    const sent = body ? JSON.parse(body) : {};
    const mayChange = (locationId: string | undefined) =>
      who.role === "OWNER" || Boolean(locationId);
    const [, , kind, id, action] = route.split(" ")[1].split("/");
    if (kind === "modifier-groups") {
      const [, , , , , choiceId, , placeId] = route.split(" ")[1].split("/");
      if (request.method === "GET" && !id)
        return send(
          200,
          groupList.filter(
            (group) => (group.locationId ?? null) === asked.get("locationId"),
          ),
        );
      if (request.method === "POST" && !id) {
        if (!mayChange(sent.locationId)) return refuse(403, "FORBIDDEN");
        const offered = (sent.choices ?? []).length;
        if (
          sent.minChoices > offered ||
          (sent.maxChoices != null &&
            (sent.maxChoices < sent.minChoices || sent.maxChoices > offered))
        )
          return refuse(422, "MODIFIER_LIMITS_INVALID");
        menu.next += 1;
        const made: MockGroup = {
          id: uuid(menu.next),
          locationId: sent.locationId,
          name: sent.name,
          minChoices: sent.minChoices,
          maxChoices: sent.maxChoices,
          choices: (sent.choices as MockChoice[]).map((choice, index) => ({
            id: uuid(menu.next * 10 + index),
            name: choice.name,
            priceDelta: choice.priceDelta ?? "0.00",
            available: true,
          })),
          archived: false,
          version: 1,
        };
        groupList.push(made);
        menu.touched = true;
        return send(201, made, { ETag: '"1"' });
      }
      const group = groupList.find((one) => one.id === id);
      if (!group) return refuse(404, "NOT_FOUND");
      if (action === "locations")
        return send(
          200,
          group.choices
            .filter((choice) => soldOutAtFirst.has(choice.id))
            .map((choice) => ({
              choiceId: choice.id,
              locationId: uuid(9),
              available: false,
            })),
        );
      if (placeId) {
        if (group.locationId) return refuse(422, "MODIFIER_GROUP_NOT_SHARED");
        if (request.method === "DELETE") soldOutAtFirst.delete(choiceId);
        else if (sent.available === false) soldOutAtFirst.add(choiceId);
        else soldOutAtFirst.delete(choiceId);
        menu.touched = true;
        return request.method === "DELETE"
          ? send(204)
          : send(200, {
              choiceId,
              locationId: placeId,
              available: sent.available,
            });
      }
      if (!mayChange(group.locationId)) return refuse(403, "FORBIDDEN");
      if (header("if-match") !== `"${group.version}"`)
        return refuse(412, "PRECONDITION_FAILED");
      const live = () => group.choices.filter((choice) => !choice.archived);
      const met = (min: number, max: number | null | undefined, n: number) =>
        min <= n && (max == null || (max >= min && max <= n));
      const choice = group.choices.find((one) => one.id === choiceId);
      if (action === "choices" && !choiceId) {
        menu.next += 1;
        group.choices.push({
          id: uuid(menu.next),
          name: sent.name,
          priceDelta: sent.priceDelta ?? "0.00",
          available: true,
        });
      } else if (action === "choices" && choice) {
        if (request.method === "PATCH") Object.assign(choice, sent);
        else {
          if (!met(group.minChoices, group.maxChoices, live().length - 1))
            return refuse(422, "MODIFIER_LIMITS_INVALID");
          choice.archived = true;
        }
      } else if (request.method === "PATCH") {
        const next = { ...group, ...sent };
        if (!met(next.minChoices, next.maxChoices, live().length))
          return refuse(422, "MODIFIER_LIMITS_INVALID");
        Object.assign(group, sent);
      } else if (action === "archive") {
        group.archived = true;
        for (const dish of menu.dishes)
          dish.groupIds = dish.groupIds?.filter((one) => one !== group.id);
      } else if (action === "restore") group.archived = false;
      else return refuse(404, "NOT_FOUND");
      group.version += 1;
      menu.touched = true;
      return send(200, group, { ETag: `"${group.version}"` });
    }
    if (kind === "items" && action === "locations") {
      const placeId = route.split(" ")[1].split("/")[5];
      const dish = menu.dishes.find((one) => one.id === id);
      if (!dish) return refuse(404, "NOT_FOUND");
      if (request.method === "GET")
        return send(
          200,
          [...placeSettings]
            .filter(([key]) => key.startsWith(`${id}:`))
            .map(([key, value]) => ({
              itemId: id,
              locationId: key.split(":")[1],
              ...value,
            })),
        );
      if (dish.locationId) return refuse(422, "ITEM_NOT_SHARED");
      if (sent.soldOutUntil && sent.availability !== "SOLD_OUT")
        return refuse(422, "INVALID_AVAILABILITY");
      menu.touched = true;
      if (request.method === "DELETE") {
        placeSettings.delete(`${id}:${placeId}`);
        return send(204);
      }
      placeSettings.set(`${id}:${placeId}`, sent);
      return send(200, { itemId: id, locationId: placeId, ...sent });
    }
    if (kind === "items" && action === "availability") {
      const dish = menu.dishes.find((one) => one.id === id);
      if (!dish) return refuse(404, "NOT_FOUND");
      if (who.role !== "OWNER" && !dish.locationId)
        return refuse(403, "FORBIDDEN");
      if (header("if-match") !== `"${dish.version}"`)
        return refuse(412, "PRECONDITION_FAILED");
      dish.availability = sent.availability;
      dish.soldOutUntil = sent.soldOutUntil;
      dish.version += 1;
      menu.touched = true;
      return send(200, dish, { ETag: `"${dish.version}"` });
    }
    if (kind === "items" && action === "image-uploads") {
      if (!pictureStorage) return refuse(503, "MEDIA_NOT_CONFIGURED");
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(sent.contentType) ||
        sent.bytes > 10 * 1024 * 1024
      )
        return refuse(422, "INVALID_IMAGE");
      menu.next += 1;
      const name = `upload-${menu.next}`;
      uploads.set(name, { type: sent.contentType, arrived: false });
      return send(200, {
        uploadUrl: `http://localhost:4010/test/uploads/${name}`,
        publicId: name,
        contentType: sent.contentType,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      });
    }
    if (
      kind === "items" &&
      (action === "image" || action === "modifier-groups")
    ) {
      const dish = menu.dishes.find((one) => one.id === id);
      if (!dish) return refuse(404, "NOT_FOUND");
      if (!mayChange(dish.locationId)) return refuse(403, "FORBIDDEN");
      if (header("if-match") !== `"${dish.version}"`)
        return refuse(412, "PRECONDITION_FAILED");
      if (action === "image") {
        if (!uploads.get(sent.publicId)?.arrived)
          return refuse(422, "IMAGE_NOT_FOUND");
        dish.imageUrl = `https://photos.test/${sent.publicId}.png`;
      } else dish.groupIds = sent.groupIds;
      dish.version += 1;
      menu.touched = true;
      return send(200, dish, { ETag: `"${dish.version}"` });
    }
    const rows: MenuRow[] =
      kind === "categories" ? menu.categories : menu.dishes;
    const reply = (row: MenuRow, status = 200) =>
      send(status, row, { ETag: `"${row.version}"` });
    if (request.method === "GET" && kind === "categories")
      return send(
        200,
        inOrder(
          menu.categories.filter(
            (row) => (row.locationId ?? null) === asked.get("locationId"),
          ),
        ),
      );
    if (request.method === "GET" && kind === "items")
      return send(
        200,
        inOrder(
          menu.dishes.filter(
            (row) => row.categoryId === asked.get("categoryId"),
          ),
        ),
      );
    if (request.method === "PUT" && id === "order") {
      const scope =
        kind === "categories"
          ? menu.categories.filter(
              (row) => (row.locationId ?? undefined) === sent.locationId,
            )
          : menu.dishes.filter((row) => row.categoryId === sent.categoryId);
      const owner =
        kind === "categories"
          ? sent.locationId
          : menu.categories.find((row) => row.id === sent.categoryId)
              ?.locationId;
      if (!mayChange(owner)) return refuse(403, "FORBIDDEN");
      const ids: string[] = sent.categoryIds ?? sent.itemIds;
      const live = scope.filter((row) => !row.archived);
      if (
        ids.length !== live.length ||
        !live.every((row) => ids.includes(row.id))
      )
        return refuse(
          409,
          kind === "categories"
            ? "CATEGORY_ORDER_MISMATCH"
            : "ITEM_ORDER_MISMATCH",
        );
      for (const row of live) {
        const to = ids.indexOf(row.id);
        if (row.position !== to) {
          row.position = to;
          row.version += 1;
        }
      }
      menu.touched = true;
      return send(204);
    }
    if (request.method === "POST" && !id) {
      if (!mayChange(sent.locationId)) return refuse(403, "FORBIDDEN");
      if (!String(sent.name ?? "").trim())
        return refuse(400, "VALIDATION_FAILED", [
          { field: "name", message: "must not be blank" },
        ]);
      const scope = rows.filter((row) =>
        kind === "categories"
          ? (row.locationId ?? undefined) === sent.locationId
          : (row as MenuDish).categoryId === sent.categoryId,
      );
      menu.next += 1;
      const made = {
        ...sent,
        id: uuid(menu.next),
        position: scope.filter((row) => !row.archived).length,
        archived: false,
        version: 1,
      };
      rows.push(made);
      menu.touched = true;
      return reply(made, 201);
    }
    const row = rows.find((one) => one.id === id);
    if (!row) return refuse(404, "NOT_FOUND");
    if (!mayChange(row.locationId)) return refuse(403, "FORBIDDEN");
    if (!header("if-match")) return refuse(428, "PRECONDITION_REQUIRED");
    if (header("if-match") !== `"${row.version}"`)
      return refuse(412, "PRECONDITION_FAILED");
    const beside = rows.filter((one) =>
      kind === "categories"
        ? (one.locationId ?? undefined) === (row.locationId ?? undefined)
        : (one as MenuDish).categoryId === (row as MenuDish).categoryId,
    );
    if (request.method === "PATCH") Object.assign(row, sent);
    else if (action === "archive" && !row.archived) {
      row.archived = true;
      row.position = undefined;
      renumber(beside);
    } else if (action === "restore" && row.archived) {
      if (
        kind === "items" &&
        menu.categories.find((one) => one.id === (row as MenuDish).categoryId)
          ?.archived
      )
        return refuse(422, "CATEGORY_ARCHIVED");
      row.position = beside.filter((one) => !one.archived).length;
      row.archived = false;
    } else return refuse(404, "NOT_FOUND");
    row.version += 1;
    menu.touched = true;
    return reply(row);
  }
  // A location's own settings: details, hours, special days, the pause.
  if (
    locationRoutes(
      {
        route,
        method: request.method,
        body,
        slug: who.slug,
        role: who.role,
        search: new URL(request.url ?? "", "http://mock").searchParams,
        header,
        send,
        refuse,
      },
      pauses,
    )
  )
    return;
  const followed = /^GET \/locations\/([^/]+)\/order-events$/.exec(route)?.[1];
  if (followed) {
    // Staff work at the first location only.
    if (
      who.role === "CUSTOMER" ||
      (who.role === "STAFF" && followed !== uuid(9))
    )
      return refuse(404, "NOT_FOUND");
    if (!openOrderEvents(followed, header("last-event-id"), response))
      return refuse(503, "LIVE_UPDATES_UNAVAILABLE");
    return;
  }
  if (route === "GET /orders") {
    const asked = new URL(request.url ?? "", "http://mock").searchParams;
    const statuses = asked.getAll("statuses");
    const locationId = asked.get("locationId");
    const from = Date.parse(asked.get("from") ?? "") || 0;
    const fulfillment = asked.get("fulfillment");
    const search = (asked.get("search") ?? "").toLowerCase();
    const size = Number(asked.get("size") ?? 20);
    const start = Number(asked.get("cursor") ?? 0);
    const found = orders
      .filter(
        (order) =>
          (statuses.length === 0 || statuses.includes(order.status)) &&
          (!locationId || order.locationId === locationId) &&
          Date.parse(order.placedAt) >= from &&
          (!fulfillment || order.fulfillment === fulfillment) &&
          `${order.orderNumber} ${order.guestName}`
            .toLowerCase()
            .includes(search),
      )
      .sort((a, b) => Date.parse(b.placedAt) - Date.parse(a.placedAt));
    return send(200, {
      ...(found.length > start + size
        ? { nextCursor: String(start + size) }
        : {}),
      orders: found
        .slice(start, start + size)
        // As the backend does for staff (KAN-341): customerName for whoever
        // ordered, and guestName only on a guest's order.
        .map(({ guestName, ...order }) => ({
          ...order,
          customerName: guestName,
          ...(order.customerId ? {} : { guestName }),
        })),
    });
  }
  if (route === "GET /orders/status-counts") {
    const locationId = new URL(
      request.url ?? "",
      "http://mock",
    ).searchParams.get("locationId");
    const mine = orders.filter(
      (order) => !locationId || order.locationId === locationId,
    );
    return send(200, {
      total: mine.length,
      statuses: [...new Set(mine.map(({ status }) => status))].map(
        (status) => ({
          status,
          orders: mine.filter((order) => order.status === status).length,
        }),
      ),
    });
  }
  if (route === "GET /orders/analytics/summary") {
    if (who.role === "STAFF") return refuse(403, "FORBIDDEN");
    const asked = new URL(request.url ?? "", "http://mock").searchParams;
    const from = asked.get("from") ?? "";
    const to = asked.get("to") ?? "";
    // Riverside has taken no orders yet.
    if (asked.get("locationId") === uuid(10))
      return send(200, { from, to, currencies: [] });
    const oneDay = from === to;
    if (Date.parse(to) - Date.parse(from) > 366 * 86_400_000 || to < from)
      return refuse(400, "REPORT_RANGE_INVALID");
    const weekdayNames = [
      "MONDAY",
      "TUESDAY",
      "WEDNESDAY",
      "THURSDAY",
      "FRIDAY",
      "SATURDAY",
      "SUNDAY",
    ];
    const usd = {
      currency: "USD",
      totals: {
        sales: oneDay ? "412.50" : "2890.75",
        orders: oneDay ? 18 : 131,
        averageOrder: oneDay ? "22.92" : "22.07",
        newGuests: oneDay ? 5 : 41,
        returningGuestOrders: oneDay ? 9 : 70,
        averageMinutesToReady: 17.6,
        foodSales: oneDay ? "361.00" : "2530.00",
        tax: oneDay ? "29.78" : "208.73",
        promoCodeOrders: oneDay ? 3 : 27,
        refunded: oneDay ? "0.00" : "26.40",
      },
      previous: {
        sales: oneDay ? "380.00" : "2610.20",
        orders: oneDay ? 16 : 120,
        tax: oneDay ? "27.40" : "188.10",
        averageOrder: oneDay ? "23.75" : "21.75",
        returningGuestOrders: oneDay ? 8 : 58,
      },
      byHour: Array.from({ length: 24 }, (_, hour) => ({
        hour,
        orders: hour === 12 ? 7 : hour === 18 ? 9 : hour === 19 ? 2 : 0,
        sales:
          hour === 12
            ? "150.25"
            : hour === 18
              ? "214.00"
              : hour === 19
                ? "48.25"
                : "0.00",
      })),
      byFulfillment: [
        {
          fulfillment: "PICKUP",
          orders: 12,
          sales: "260.50",
          averageOrder: "21.71",
        },
        {
          fulfillment: "DELIVERY",
          orders: 6,
          sales: "152.00",
          averageOrder: "25.33",
        },
      ],
      byChannel: [
        { channel: "WEBSITE", orders: 11, sales: "262.50" },
        { channel: "TILL", orders: 4, sales: "71.20" },
        { channel: "DOORDASH", orders: 3, sales: "78.80" },
      ],
      byPaymentMethod: [
        { paymentMethod: "ONLINE", orders: 15, sales: "352.50" },
        { paymentMethod: "CASH_ON_PICKUP", orders: 3, sales: "60.00" },
        { paymentMethod: "CASH_AT_TILL", orders: 4, sales: "71.20" },
        { paymentMethod: "DOORDASH", orders: 3, sales: "64.80" },
        { paymentMethod: "CUSTOM_TENDER", orders: 3, sales: "58.40" },
      ],
      customTenders: [
        { name: "House voucher", orders: 2, sales: "42.10" },
        { name: "Campus Eats", orders: 1, sales: "16.30" },
      ],
      byWeekday: weekdayNames.map((weekday, index) => ({
        weekday,
        days: 4,
        orders: 12 + index * 3,
        sales: `${300 + index * 40}.00`,
      })),
      // Lunch and dinner, busier towards the weekend.
      byWeekdayAndHour: weekdayNames.flatMap((weekday, index) => [
        { weekday, hour: 12, orders: 8 + index * 2 },
        { weekday, hour: 13, orders: 4 },
        { weekday, hour: 18, orders: 16 + index * 4 },
        { weekday, hour: 19, orders: 12 },
      ]),
      topBySales: [
        {
          menuItemId: uuid(2),
          name: "Dal bhat thali",
          sold: 6,
          foodSales: "190.00",
          shareOfSales: "0.41",
        },
        {
          menuItemId: uuid(1),
          name: "Chicken momo",
          sold: 14,
          foodSales: "175.00",
          shareOfSales: "0.38",
        },
      ],
      topByQuantity: [
        {
          menuItemId: uuid(1),
          name: "Chicken momo",
          sold: 14,
          foodSales: "175.00",
          shareOfSales: "0.38",
        },
        {
          menuItemId: uuid(2),
          name: "Dal bhat thali",
          sold: 6,
          foodSales: "190.00",
          shareOfSales: "0.41",
        },
      ],
    };
    return send(200, {
      from,
      to,
      previousFrom: "2026-12-18",
      previousTo: "2026-12-18",
      currencies: [
        usd,
        // A second currency, as a restaurant with a location abroad has.
        ...(asked.get("locationId")
          ? []
          : [
              {
                currency: "CAD",
                totals: { sales: "95.00", orders: 4, averageOrder: "23.75" },
                previous: { sales: "0.00", orders: 0 },
              },
            ]),
      ],
    });
  }
  if (route === "GET /orders/analytics") {
    if (who.role === "STAFF") return refuse(403, "FORBIDDEN");
    const asked = new URL(request.url ?? "", "http://mock").searchParams;
    if (asked.get("locationId") === uuid(10)) return send(200, { days: [] });
    const to = asked.get("to") ?? new Date().toISOString().slice(0, 10);
    // Every day had orders, by pickup and by delivery: a day's rows are for
    // the page to put together. The last day is always the same.
    const last = Date.parse(`${to}T00:00:00Z`);
    const first = Date.parse(`${asked.get("from") ?? to}T00:00:00Z`);
    const row = (date: string, fulfillment: string, orders: number) => ({
      date,
      locationId: uuid(9),
      currency: "USD",
      fulfillment,
      orders,
      foodSales: `${orders * 20}.10`,
      sales: `${orders * 23}.00`,
    });
    const days = [];
    for (let at = first, n = 0; at <= last && n < 400; at += 86_400_000, n++) {
      const date = new Date(at).toISOString().slice(0, 10);
      const busy = new Date(at).getUTCDay() % 6 === 0 ? 6 : 0;
      days.push(
        row(date, "PICKUP", at === last ? 12 : 5 + busy + ((n * 7) % 5)),
        row(date, "DELIVERY", at === last ? 9 : 3 + busy + ((n * 5) % 4)),
      );
    }
    return send(200, {
      days: [
        ...days,
        { ...row(to, "PICKUP", 4), currency: "CAD", locationId: uuid(10) },
      ],
    });
  }

  const order = orders.find(({ id }) => pathname.includes(id));
  // Staff see only the orders of the location they work at: the rest read
  // as not found, as the backend answers.
  if (!order || (who.role === "STAFF" && order.locationId !== uuid(9)))
    return refuse(404, "ORDER_NOT_FOUND");
  if (pathname.endsWith("/print-jobs")) {
    const jobs = printJobs.get(order.id) ?? [];
    if (request.method === "GET")
      return send(200, {
        content: [...jobs].reverse(),
        page: {
          size: 10,
          number: 0,
          totalElements: jobs.length,
          totalPages: 1,
        },
      });
    const { document } = JSON.parse(body);
    const job = {
      id: `job-${jobs.length + 1}`,
      document,
      reason: "REPRINT",
      printerName: "Kitchen printer",
      createdAt: new Date().toISOString(),
      // The receipt printer is switched off in this stand-in.
      outcome: document === "CUSTOMER_RECEIPT" ? "TIMED_OUT" : "PRINTED",
    };
    printJobs.set(order.id, [...jobs, job]);
    return send(201, job);
  }
  const given = refundedUnits.get(order.id) ?? {};
  const made = refunds.get(order.id) ?? [];
  const totalCents = Math.round(Number(order.total) * 100);
  const sumOf = (statuses: string[]) =>
    made
      .filter((refund) => statuses.includes(refund.status))
      .reduce(
        (sum, refund) => sum + Math.round(Number(refund.amount) * 100),
        0,
      );
  const leftCents = totalCents - sumOf(["PENDING", "SUCCEEDED"]);
  if (pathname.endsWith("/refunds") || pathname.endsWith("/refunds/quote")) {
    if (who.role === "STAFF") return refuse(403, "FORBIDDEN");
    if (request.method === "GET") {
      // The payment provider confirms a refund a moment after it is asked for.
      const answer = {
        currency: order.currency,
        total: order.total,
        refunded: cents(sumOf(["SUCCEEDED"])),
        pending: cents(sumOf(["PENDING"])),
        remaining: cents(leftCents),
        refunds: made.map((refund) => ({ ...refund })),
      };
      for (const refund of made)
        if (refund.status === "PENDING") refund.status = "SUCCEEDED";
      return send(200, answer);
    }
    if (order.payment === "CASH_DUE" || order.paymentMethod === "CASH_AT_TILL")
      return refuse(422, "REFUND_NOT_REFUNDABLE");
    const ask = JSON.parse(body) as {
      kind: string;
      amount?: string;
      reason?: string;
      items?: { lineId: string; units: number }[];
    };
    const key = header("idempotency-key");
    const before = key ? refundAnswers.get(`${order.id}:${key}`) : undefined;
    if (before && request.method === "POST" && pathname.endsWith("/refunds"))
      return send(202, before);
    if (leftCents <= 0) return refuse(422, "REFUND_ALREADY_REFUNDED");
    const lines = order.lines as ReturnType<typeof line>[];
    let itemValue = 0;
    let taxShare = 0;
    let amount = leftCents;
    if (ask.kind === "ITEMS") {
      if (!ask.items?.length) return refuse(400, "REFUND_NOTHING_SELECTED");
      for (const item of ask.items) {
        const found = lines.find((one) => one.lineId === item.lineId);
        if (!found) return refuse(422, "REFUND_NOT_ON_ORDER");
        if (item.units > found.quantity - (given[found.lineId] ?? 0))
          return refuse(422, "REFUND_MORE_THAN_LEFT");
        const [price, tax] = unitCents[found.itemName] ?? [0, 0];
        itemValue += price * item.units;
        taxShare += tax * item.units;
      }
      amount = itemValue + taxShare;
    } else if (ask.kind === "AMOUNT") {
      if (!/^\d+\.\d\d$/.test(ask.amount ?? ""))
        return refuse(400, "REFUND_NOT_WHOLE_CENTS");
      amount = Math.round(Number(ask.amount) * 100);
    }
    if (amount > leftCents) return refuse(422, "REFUND_EXCEEDS_REMAINING");
    const needsOwner = who.role === "MANAGER" && amount > managerRefundLimit;
    if (pathname.endsWith("/quote"))
      return send(200, {
        currency: order.currency,
        amount: cents(amount),
        ...(ask.kind === "ITEMS"
          ? { itemValue: cents(itemValue), taxShare: cents(taxShare) }
          : {}),
        discountShare: "0.00",
        feeShare: "0.00",
        needsOwner,
        paidBackInFull: amount === leftCents,
        items: ask.items,
      });
    if (!ask.reason?.trim()) return refuse(400, "VALIDATION_FAILED");
    if (needsOwner) return refuse(403, "REFUND_NEEDS_OWNER");
    // Not in the contract: a refund the card's bank turns down.
    const failed = /bank says no/i.test(ask.reason);
    const refund: MockRefund = {
      id: uuid(800 + refundAnswers.size + made.length),
      kind: ask.kind,
      amount: cents(amount),
      currency: order.currency,
      reason: ask.reason,
      status: failed ? "FAILED" : "PENDING",
      ...(failed
        ? { failureReason: "The card's bank refused the refund" }
        : {}),
      requestedAt: new Date().toISOString(),
      source: "DISHPATCH",
      items: ask.items,
    };
    refunds.set(order.id, [...made, refund]);
    if (key) refundAnswers.set(`${order.id}:${key}`, refund);
    if (!failed) {
      const units = { ...given };
      for (const one of ask.kind === "ITEMS"
        ? (ask.items ?? [])
        : ask.kind === "FULL"
          ? lines.map((each) => ({
              lineId: each.lineId,
              units: each.quantity - (given[each.lineId] ?? 0),
            }))
          : [])
        units[one.lineId] = (units[one.lineId] ?? 0) + one.units;
      refundedUnits.set(order.id, units);
      order.payment = amount === leftCents ? "REFUNDED" : "PARTIALLY_REFUNDED";
    }
    return send(202, refund);
  }
  const etag = `"${order.version}"`;
  const detail = {
    ...order,
    lines: (order.lines as ReturnType<typeof line>[]).map((one) => ({
      ...one,
      refundedQuantity: given[one.lineId] ?? 0,
    })),
    // As the backend does for staff (KAN-341): `customer` for whoever
    // ordered, and `guest` only on a guest's order.
    ...(order.customerId
      ? {
          guestName: undefined,
          customer: {
            name: order.guestName,
            phone: "+12175550188",
            email: "zoe@example.test",
          },
        }
      : {
          guest: {
            name: order.guestName,
            phone: "+12175550123",
            email: "guest@example.test",
          },
          customer: {
            name: order.guestName,
            phone: "+12175550123",
            email: "guest@example.test",
          },
        }),
    totals: {
      currency: order.currency,
      subtotal: "11.50",
      tax: "1.00",
      total: order.total,
      refunded: cents(sumOf(["PENDING", "SUCCEEDED"])),
    },
    history: histories.get(order.id) ?? [],
  };
  if (request.method === "GET") return send(200, detail, { ETag: etag });
  if (!header("if-match")) return refuse(428, "PRECONDITION_REQUIRED");
  if (header("if-match") !== etag) return refuse(412, "PRECONDITION_FAILED");
  if (["PICKED_UP", "DELIVERED", "CANCELLED"].includes(order.status))
    return refuse(422, "ORDER_STATUS_NOT_ALLOWED");
  // Staff move an order for a set time, until the kitchen starts it.
  if (pathname.endsWith("/requested-time")) {
    const { requestedTime } = JSON.parse(body);
    if (!order.requestedTime) return refuse(422, "ORDER_NOT_SCHEDULED");
    if (!["PENDING", "CONFIRMED"].includes(order.status))
      return refuse(422, "ORDER_RESCHEDULE_TOO_LATE");
    if (!offeredTime.test(requestedTime))
      return refuse(422, "REQUESTED_TIME_NOT_AVAILABLE");
    Object.assign(order, {
      requestedTime,
      kitchenAt: new Date(
        Date.parse(requestedTime) - 20 * 60_000,
      ).toISOString(),
      version: order.version + 1,
    });
    return send(
      200,
      { ...detail, requestedTime },
      { ETag: `"${order.version}"` },
    );
  }
  const change = JSON.parse(body);
  histories.set(order.id, [
    ...(histories.get(order.id) ?? []),
    {
      from: order.status,
      to: change.status,
      reason: change.reason,
      changedAt: new Date().toISOString(),
      changedBy: `${slug}-${who.role}`,
    },
  ]);
  order.status = change.status;
  order.version += 1;
  tellOrderChange(order, "STATUS");
  return send(200, detail, { ETag: `"${order.version}"` });
}).listen(4010);

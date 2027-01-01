/**
 * How an order is paid, for the words about it and for where money goes back:
 *
 * - `card`: online, when it was placed. An order from before the backend sent
 *   `paymentMethod` counts as one, as it always did.
 * - `cash`: in person, at the counter or the door.
 * - `till`: in cash that a paired till took (KAN-375). It is in that till's
 *   drawer, so it goes back at the till and nowhere else.
 * - `parts`: in several payments that tills took, such as half in cash and
 *   half by card. Each goes back at a till, the way it came.
 * - `elsewhere`: at the delivery service, website or till that the order was
 *   made at (KAN-435). Its money never came here, so none goes back from here.
 * - `other`: a way that was added to the backend later. It is never called a
 *   card.
 *
 * It takes any text: the backend can send a way before it is in our copy of
 * its API file.
 */
export type HowPaid =
  "card" | "cash" | "till" | "parts" | "elsewhere" | "other";
export function howPaid({
  paymentMethod,
}: {
  paymentMethod?: string;
}): HowPaid {
  switch (paymentMethod) {
    case undefined:
    case "ONLINE":
      return "card";
    case "CASH_ON_PICKUP":
    case "CASH_ON_DELIVERY":
      return "cash";
    case "CASH_AT_TILL":
      return "till";
    case "SPLIT":
      return "parts";
    case "ELSEWHERE":
      return "elsewhere";
    default:
      return "other";
  }
}

/**
 * What the delivery services are called that a guest may have paid (KAN-460).
 * A till writes it down on the order. The service holds the money.
 */
const services: Readonly<Record<string, string>> = {
  GRUBHUB: "Grubhub",
  DOORDASH: "DoorDash",
  UBER_EATS: "Uber Eats",
};
export const serviceName = (paymentMethod: string | undefined) =>
  services[paymentMethod ?? ""];

/**
 * Where an order that was made elsewhere was paid, by its channel. It reads
 * on from "Paid".
 */
const places: Readonly<Record<string, string>> = {
  DOORDASH: "on DoorDash",
  GRUBHUB: "on Grubhub",
  OTHER_WEBSITE: "on the other website",
  OTHER_TILL: "at the other till",
};
/** Whether orders from a channel are paid there, and never here. */
export const isPaidThere = (channel: string | undefined) =>
  Object.hasOwn(places, channel ?? "");
export const paidWhere = (channel: string | undefined) =>
  places[channel ?? ""] ?? "elsewhere";

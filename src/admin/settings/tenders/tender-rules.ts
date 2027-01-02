import type {
  CustomTenderRequest,
  CustomTendersRequest,
  CustomTendersRequestServicesItem,
  CustomTendersResponse,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { problemText } from "../../problems";

// The words and rules of the Till payment methods part of Settings (KAN-461). The
// backend takes a location's own ways to pay whole and in order, so every
// change here is a function from the newest list read to the one to save.

/** The backend's limits. */
export const nameMax = 24;
export const shownMax = 15;
const listMax = 50;

/** What every till has a button for. */
export const builtIn = ["Cash", "Card"];

export type Service = CustomTendersRequestServicesItem;

/** The delivery services that a restaurant can put on its tills. */
export const deliveryServices: readonly { id: Service; name: string }[] = [
  { id: "GRUBHUB", name: "Grubhub" },
  { id: "DOORDASH", name: "DoorDash" },
  { id: "UBER_EATS", name: "Uber Eats" },
];

/** What is saved, without `services` where the backend can't choose them yet. */
export const savedOf = (read: CustomTendersResponse): CustomTendersRequest => ({
  tenders: (read.tenders ?? []).map(({ id, name, shown }) => ({
    id,
    name: name ?? "",
    shown: shown ?? false,
  })),
  services: read.services,
});

/** Puts a delivery service on the till, or takes it off. */
export const showService = (
  { tenders, services = [] }: CustomTendersRequest,
  service: Service,
  shown: boolean,
): CustomTendersRequest => ({
  tenders,
  services: [
    ...services.filter((one) => one !== service),
    ...(shown ? [service] : []),
  ],
});

/** Changes one way to pay, and only that one. */
export const changeTender = (
  tenders: readonly CustomTenderRequest[],
  id: string | undefined,
  change: Partial<CustomTenderRequest>,
) => tenders.map((one) => (one.id === id ? { ...one, ...change } : one));

/** What is wrong with a name, or nothing. */
export function nameProblem(
  tenders: readonly CustomTenderRequest[],
  id: string | undefined,
  name: string,
) {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return "Enter a name.";
  // The backend refuses these names.
  if ([...builtIn, "Credit card"].some((one) => one.toLowerCase() === wanted))
    return "This payment method is always on.";
  if (deliveryServices.some((one) => one.name.toLowerCase() === wanted))
    return "Turn this on under Delivery services.";
  const same = tenders.find(
    (one) => one.id !== id && one.name.trim().toLowerCase() === wanted,
  );
  if (!same) return undefined;
  return same.shown
    ? "This name is already used."
    : "This name is already used. Turn that one on instead.";
}

/** Why no more can be shown on the till, or nothing. */
export const fullProblem = (tenders: readonly CustomTenderRequest[]) =>
  tenders.filter(({ shown }) => shown).length >= shownMax
    ? `You can turn on up to ${shownMax} custom payment methods.`
    : tenders.length >= listMax
      ? `You can add up to ${listMax} custom payment methods.`
      : undefined;

/** Why the list was not saved. */
export function tenderProblem(error: unknown): string {
  if (
    error instanceof ApiProblem &&
    (error.status === 412 ||
      error.code === "STALE_VERSION" ||
      error.code === "CUSTOM_TENDERS_INVALID")
  )
    return "Someone else changed these settings. Check them and try again.";
  return problemText(error);
}

import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Session } from "@/api/session";
import {
  forgetPlaces,
  placeKey,
  readPlace,
  useDeliveryPlace,
} from "./delivery-place";

let session: Session = { status: "signedOut", ended: false };
vi.mock("@/api/session", () => ({ useSession: () => session }));
afterEach(() => {
  forgetPlaces();
  sessionStorage.clear();
  session = { status: "signedOut", ended: false };
});

const place = {
  address: {
    line1: "18 Linden Court",
    city: "Springfield",
    region: "IL",
    postalCode: "62704",
    countryCode: "US",
  },
  fee: { amount: "3.99", currency: "USD" },
};
const signIn = (id: string) => {
  session = { status: "signedIn", profile: { id } } as Session;
};

test("a guest's address is kept for the visit, per location", () => {
  const { result } = renderHook(() => useDeliveryPlace("loc"));
  expect(result.current.place).toBeUndefined();
  act(() => result.current.set(place));
  expect(result.current.place).toEqual({ ...place, minimum: undefined });
  expect(
    renderHook(() => useDeliveryPlace("other")).result.current.place,
  ).toBeUndefined();
  act(() => result.current.set(undefined));
  expect(sessionStorage.getItem(placeKey("loc"))).toBeNull();
});

test("a guest who signs in carries on with the address they typed", () => {
  const { result, rerender } = renderHook(() => useDeliveryPlace("loc"));
  act(() => result.current.set(place));
  signIn("c1");
  rerender();
  expect(result.current.place?.address.line1).toBe("18 Linden Court");
});

test("a customer's address is shown to nobody else", () => {
  signIn("c1");
  const { result, rerender } = renderHook(() => useDeliveryPlace("loc"));
  act(() => result.current.set(place));
  expect(readPlace(sessionStorage.getItem(placeKey("loc")))?.owner).toBe("c1");
  expect(result.current.place?.address.line1).toBe("18 Linden Court");
  // Signed out, with the address still in the tab's storage.
  session = { status: "signedOut", ended: true };
  rerender();
  expect(result.current.place).toBeUndefined();
  // Another customer in the same tab.
  signIn("c2");
  rerender();
  expect(result.current.place).toBeUndefined();
  // While the session is still being read, nothing is assumed.
  session = { status: "loading" } as Session;
  rerender();
  expect(result.current.place).toBeUndefined();
});

test("every kept address is dropped at once", () => {
  const { result } = renderHook(() => useDeliveryPlace("loc"));
  act(() => result.current.set(place));
  sessionStorage.setItem("dishpatch.plan.loc", "{}");
  act(() => forgetPlaces());
  expect(result.current.place).toBeUndefined();
  expect(sessionStorage.getItem(placeKey("loc"))).toBeNull();
  // The order's plan is not an address and stays.
  expect(sessionStorage.getItem("dishpatch.plan.loc")).toBe("{}");
});

test("something else under the key is not an address", () => {
  expect(readPlace("not json")).toBeUndefined();
  expect(readPlace('{"address":{"line1":""}}')).toBeUndefined();
});

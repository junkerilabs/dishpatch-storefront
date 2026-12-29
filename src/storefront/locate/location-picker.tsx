"use client";

import { MapPin } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import type { LocationSummary } from "@/api/generated/model";
import { cartCount, useCart } from "@/storefront/ordering/cart-store";
import { planKey, readPlan } from "@/storefront/ordering/order-plan";
import { addressLine, openLine } from "@/storefront/site/location-lines";
import { pages } from "@/storefront/site/pages";
import {
  choiceCookie,
  milesLabel,
  nearestFirst,
  offering,
  searchLocations,
} from "./locate-rules";

type Position =
  | { state: "idle" | "asking" }
  | { state: "known"; latitude: number; longitude: number }
  | { state: "refused"; text: string };

/**
 * Choosing which location to order from, when the restaurant has more than
 * one. The guest's position is asked for only when they press the button,
 * and the list works without it.
 */
export function LocationPicker({
  restaurant,
  locations,
  currentId,
  now,
}: {
  restaurant: string;
  locations: LocationSummary[];
  /** The location this visit orders from now. */
  currentId: string | undefined;
  /** When the page was asked for, as an ISO time. */
  now: string;
}) {
  const id = useId();
  const [picked, setPicked] = useState(currentId ?? locations[0]?.id ?? "");
  const [remember, setRemember] = useState(false);
  const [position, setPosition] = useState<Position>({ state: "idle" });
  const cart = useCart(currentId);
  const inCart = cartCount(cart.cart);
  const current = locations.find((location) => location.id === currentId);
  const chosen = locations.find((location) => location.id === picked);
  const [way, setWay] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [typed, setTyped] = useState("");
  const anyDelivers = offering(locations, "DELIVERY").length > 0;
  const offered = offering(locations, way);
  const rows = nearestFirst(
    searchLocations(offered, typed),
    position.state === "known" ? position : undefined,
  );

  function locate() {
    if (!navigator.geolocation)
      return setPosition({
        state: "refused",
        text: "This browser cannot share your position. Pick a location by its address.",
      });
    setPosition({ state: "asking" });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        setPosition({
          state: "known",
          latitude: coords.latitude,
          longitude: coords.longitude,
        }),
      () =>
        setPosition({
          state: "refused",
          text: "We could not get your position. Pick a location by its address.",
        }),
      { maximumAge: 300_000, timeout: 10_000 },
    );
  }

  function choose(event: FormEvent) {
    event.preventDefault();
    const cookie = choiceCookie(picked, remember);
    if (!cookie) return;
    // biome-ignore lint/suspicious/noDocumentCookie: the server reads this cookie to draw the chosen location's pages; the Cookie Store API is not in every browser
    document.cookie = cookie;
    try {
      // Pickup or delivery goes with the order's plan at that location.
      const key = planKey(picked);
      sessionStorage.setItem(
        key,
        JSON.stringify({
          ...readPlan(sessionStorage.getItem(key)),
          fulfillment: way,
          requestedTime: undefined,
        }),
      );
    } catch {
      // Storage is switched off: the menu asks again.
    }
    // A full load, so every page is drawn again for the chosen location.
    window.location.assign(pages.menu);
  }

  return (
    <form
      onSubmit={choose}
      aria-labelledby={`${id}-h`}
      // A long location name wraps inside the card and never widens it.
      className="mx-auto grid w-full max-w-[560px] gap-5 rounded-panel border border-line bg-card p-[clamp(20px,3cqi,30px)] *:min-w-0"
    >
      <h1 id={`${id}-h`} className="sf-h m-0 text-[32px]">
        Choose a location
      </h1>
      {anyDelivers && (
        <fieldset className="m-0 grid grid-cols-2 gap-1 rounded-button border-0 bg-band p-1">
          <legend className="sr-only">Pickup or delivery</legend>
          {(["PICKUP", "DELIVERY"] as const).map((one) => (
            <label
              key={one}
              className="grid min-h-[46px] cursor-pointer place-items-center rounded-button font-bold has-checked:bg-ink has-checked:text-page has-focus-visible:outline-2 has-focus-visible:outline-ink has-focus-visible:outline-offset-2"
            >
              <input
                type="radio"
                name={`${id}-way`}
                className="sr-only"
                checked={way === one}
                onChange={() => {
                  setWay(one);
                  // A location that does not offer it cannot stay picked.
                  const still = offering(locations, one);
                  if (!still.some((location) => location.id === picked))
                    setPicked(still[0]?.id ?? "");
                }}
              />
              {one === "PICKUP" ? "Pickup" : "Delivery"}
            </label>
          ))}
        </fieldset>
      )}
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-find`} className="font-bold text-[14px]">
          Find the nearest {restaurant}
        </label>
        <div className="flex min-w-0 gap-2">
          <input
            id={`${id}-find`}
            type="search"
            autoComplete="off"
            placeholder="City, ZIP code or address"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              // Enter searches; it does not choose a location.
              if (event.key === "Enter") event.preventDefault();
            }}
            className="min-h-[50px] min-w-0 flex-1 rounded-button border border-line bg-page px-3.5 text-[16px] text-ink"
          />
          <button
            type="button"
            aria-label={
              position.state === "asking"
                ? "Finding you…"
                : "Find the nearest to me"
            }
            className="grid size-[50px] shrink-0 cursor-pointer place-items-center rounded-button border border-line bg-card text-brand disabled:opacity-60"
            disabled={position.state === "asking"}
            onClick={locate}
          >
            <MapPin size={20} aria-hidden="true" />
          </button>
        </div>
        <p role="status" className="m-0 text-[14px] text-quiet empty:hidden">
          {position.state === "refused"
            ? position.text
            : position.state === "known"
              ? "Sorted by distance from you. Your position is not kept."
              : ""}
        </p>
      </div>
      <p role="status" className="m-0 font-bold">
        {rows.length === 0
          ? typed.trim()
            ? "No location matches that. Try a city or a ZIP code."
            : "No location offers that right now."
          : `${rows.length} ${restaurant} ${rows.length === 1 ? "location" : "locations"}${position.state === "known" ? ", nearest first" : ""}`}
      </p>
      <fieldset className="m-0 grid min-w-0 gap-3 border-0 p-0">
        <legend className="sr-only">Locations</legend>
        {rows.map(({ location, miles }) => {
          const open = openLine(location, new Date(now));
          return (
            <label
              key={location.id}
              data-location
              className="grid cursor-pointer grid-cols-[auto_1fr_auto] items-start gap-x-3.5 gap-y-0.5 rounded-[calc(var(--sf-r)*0.5)] border border-line p-4 has-[:checked]:border-2 has-[:checked]:border-brand has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
            >
              <input
                type="radio"
                name="location"
                className="mt-1 size-5 accent-(--sf-pri)"
                checked={picked === location.id}
                onChange={() => setPicked(location.id ?? "")}
              />
              <span className="grid min-w-0 gap-0.5 [overflow-wrap:anywhere]">
                <span className="font-bold text-[18px]">{location.name}</span>
                {addressLine(location) && (
                  <span className="text-quiet">{addressLine(location)}</span>
                )}
                {open && (
                  <span className={open.open ? "font-semibold" : "text-quiet"}>
                    {open.text}
                  </span>
                )}
              </span>
              {miles !== undefined && (
                <span className="font-bold text-[14px]">
                  {milesLabel(miles)}
                </span>
              )}
            </label>
          );
        })}
      </fieldset>
      {inCart > 0 && picked !== currentId && current && chosen && (
        <p
          role="status"
          className="m-0 rounded-[calc(var(--sf-r)*0.5)] bg-band p-4"
        >
          Your order from {current.name} has {inCart}{" "}
          {inCart === 1 ? "dish" : "dishes"}. It stays with {current.name}:
          menus and prices differ by location, so at {chosen.name} you start a
          new order.
        </p>
      )}
      <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5">
        <input
          type="checkbox"
          className="size-5 accent-(--sf-pri)"
          checked={remember}
          onChange={(event) => setRemember(event.target.checked)}
        />
        Remember this location for next time
      </label>
      <button
        type="submit"
        disabled={!chosen}
        className="sf-btn cursor-pointer justify-center whitespace-normal border-0 bg-brand py-3 text-center text-on-brand disabled:opacity-60"
      >
        Order from {chosen?.name ?? "this location"}
      </button>
    </form>
  );
}

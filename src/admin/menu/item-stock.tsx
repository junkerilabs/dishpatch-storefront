"use client";

import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  clearMenuItemLocationSettings,
  setMenuItemAvailability,
  setMenuItemLocationSettings,
  useListMenuItemLocationSettings,
} from "@/api/generated/endpoints/menu-item-controller/menu-item-controller";
import { getGetLocationQueryOptions } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import type {
  ItemResponse,
  LocationSettingsResponse,
  LocationSummary,
} from "@/api/generated/model";
import { Button, LinkButton } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { formatMoney } from "@/lib/money";
import { menuProblem, typedPrice, versionTag } from "./menu-rules";
import {
  type Availability,
  atLocation,
  type Opening,
  soldOutRequest,
  stockWords,
} from "./stock-rules";

type Choice = "same" | "in" | "today" | "out" | "hidden";
const choiceOf = (
  availability: Availability | undefined,
  until: string | undefined,
): Choice =>
  availability === "HIDDEN"
    ? "hidden"
    : availability === "SOLD_OUT"
      ? until
        ? "today"
        : "out"
      : availability === "AVAILABLE"
        ? "in"
        : "same";

/** The stock part of a request for one choice. */
function stockFor(choice: Choice, opening: Opening | undefined) {
  if (choice === "today") return soldOutRequest(new Date(), opening);
  if (choice === "out") return { availability: "SOLD_OUT" as const };
  if (choice === "hidden") return { availability: "HIDDEN" as const };
  if (choice === "in") return { availability: "AVAILABLE" as const };
  return {};
}

const stockOptions = (
  <>
    <option value="in">In stock</option>
    <option value="today">Sold out until it next opens</option>
    <option value="out">Sold out until switched back</option>
    <option value="hidden">Hidden from the menu</option>
  </>
);

/**
 * Where and when an item is sold: for a shared item, everywhere and at each
 * location with its own price; for a location's own item, there.
 */
export function ItemStock({
  item,
  locations,
  currency,
  mayChange,
  onChanged,
}: {
  item: ItemResponse;
  /** The locations this person works at. */
  locations: readonly LocationSummary[];
  currency: string | undefined;
  /** Whether this person changes the item itself. */
  mayChange: boolean;
  onChanged: (item: ItemResponse) => void;
}) {
  const queries = useQueryClient();
  const shared = !item.locationId;
  const places = shared
    ? locations
    : locations.filter(({ id }) => id === item.locationId);
  const details = useQueries({
    queries: places.map((place) => getGetLocationQueryOptions(place.id ?? "")),
  });
  const openingOf = (place: LocationSummary): Opening => ({
    ...place,
    ...details[places.findIndex(({ id }) => id === place.id)]?.data?.data,
  });
  const settings = useListMenuItemLocationSettings(item.id ?? "", {
    query: { enabled: shared && Boolean(item.id) },
  });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [prices, setPrices] = useState<Record<string, string>>({});

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setProblem(undefined);
    try {
      await action();
    } catch (error) {
      setProblem(menuProblem(error));
    } finally {
      setBusy(false);
      await queries.invalidateQueries({
        predicate: ({ queryKey }) =>
          typeof queryKey[0] === "string" && queryKey[0].includes("/menu"),
      });
    }
  }
  const setItem = (choice: Choice, opening: Opening | undefined) =>
    act(async () => {
      const stock = stockFor(choice, opening);
      if (stock.availability === undefined) return;
      onChanged(
        (
          await setMenuItemAvailability(
            item.id ?? "",
            stock,
            ifMatch(versionTag(item)),
          )
        ).data,
      );
    });
  /** A location keeps a row of its own only while it differs from the item. */
  const setPlace = (
    place: LocationSummary,
    own: LocationSettingsResponse | undefined,
    change: { choice?: Choice; price?: string | null },
  ) =>
    act(() => {
      const price =
        change.price === undefined ? own?.price : (change.price ?? undefined);
      const stock =
        change.choice === undefined
          ? own?.availability
            ? { availability: own.availability, soldOutUntil: own.soldOutUntil }
            : {}
          : stockFor(change.choice, openingOf(place));
      return price === undefined && stock.availability === undefined
        ? clearMenuItemLocationSettings(item.id ?? "", place.id ?? "")
        : setMenuItemLocationSettings(item.id ?? "", place.id ?? "", {
            price,
            ...stock,
          });
    });

  const money = (amount: string | undefined) =>
    currency ? formatMoney({ amount, currency }) : (amount ?? "");

  return (
    <Card aria-label="Where and when it is sold" className="p-4">
      <h2 className="text-[17px] font-bold">Where and when it is sold</h2>
      <p className="text-mut mb-2 text-sm">
        A change here is saved at once, and guests see it straight away. “Sold
        out until it next opens” ends by itself when the location next opens.
      </p>
      {problem ? (
        <Notice title="Not saved" className="mb-2">
          <p>{problem}</p>
        </Notice>
      ) : null}
      <ul className="m-0 list-none p-0">
        {shared ? (
          <li className="border-line flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t py-2">
            <span className="min-w-0">
              <b className="block">Every location</b>
              <span className="text-mut text-[13px]">
                {stockWords(item.availability, item.soldOutUntil)} ·{" "}
                {money(item.price)}
              </span>
            </span>
            {mayChange ? (
              <Select
                aria-label="Stock at every location"
                className="w-auto"
                disabled={busy}
                value={choiceOf(item.availability ?? "AVAILABLE", undefined)}
                onChange={(event) =>
                  void setItem(event.target.value as Choice, undefined)
                }
              >
                <option value="in">In stock</option>
                <option value="out">Sold out until switched back</option>
                <option value="hidden">Hidden from the menu</option>
              </Select>
            ) : null}
          </li>
        ) : null}
        {places.map((place) => {
          const own = shared
            ? settings.data?.data.find((one) => one.locationId === place.id)
            : undefined;
          const here = atLocation(item, own);
          const typed = prices[place.id ?? ""] ?? "";
          const amount = typedPrice(typed);
          return (
            <li
              key={place.id}
              data-place={place.name}
              className="border-line grid gap-2 border-t py-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="min-w-0">
                  <b className="block">{place.name}</b>
                  <span className="text-mut text-[13px]">
                    {stockWords(
                      here.availability,
                      here.soldOutUntil,
                      place.timeZone,
                    )}{" "}
                    · {money(here.price)}
                    {here.ownPrice ? " (its own price)" : ""}
                  </span>
                </span>
                <Select
                  aria-label={`Stock at ${place.name}`}
                  className="w-auto"
                  disabled={busy || (!shared && !mayChange)}
                  value={
                    shared
                      ? choiceOf(own?.availability, own?.soldOutUntil)
                      : choiceOf(
                          item.availability ?? "AVAILABLE",
                          item.soldOutUntil,
                        )
                  }
                  onChange={(event) => {
                    const choice = event.target.value as Choice;
                    void (shared
                      ? setPlace(place, own, { choice })
                      : setItem(choice, openingOf(place)));
                  }}
                >
                  {shared ? (
                    <option value="same">Same as every location</option>
                  ) : null}
                  {stockOptions}
                </Select>
              </div>
              {shared ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label={`Own price at ${place.name}`}
                    className="w-32"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder={here.ownPrice ? here.price : "Own price"}
                    value={typed}
                    onChange={(event) =>
                      setPrices({
                        ...prices,
                        [place.id ?? ""]: event.target.value,
                      })
                    }
                  />
                  <Button
                    small
                    disabled={busy || !amount}
                    onClick={() =>
                      void setPlace(place, own, { price: amount }).then(() =>
                        setPrices({ ...prices, [place.id ?? ""]: "" }),
                      )
                    }
                  >
                    Set {place.name}’s price
                  </Button>
                  {here.ownPrice ? (
                    <LinkButton
                      disabled={busy}
                      onClick={() => void setPlace(place, own, { price: null })}
                    >
                      Use the menu price at {place.name}
                    </LinkButton>
                  ) : null}
                  {typed && !amount ? (
                    <span className="text-badtx text-[13px] font-semibold">
                      Enter a price, such as 12.50.
                    </span>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

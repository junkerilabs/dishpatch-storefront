"use client";

import {
  Fragment,
  type KeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { listAddresses } from "@/api/generated/endpoints/address-controller/address-controller";
import { checkDelivery } from "@/api/generated/endpoints/delivery-check-controller/delivery-check-controller";
import type {
  Money,
  OrderAddressRequest,
  SavedAddress,
} from "@/api/generated/model";
import { formatMoney } from "@/lib/money";
import { addressLines } from "@/storefront/account/addresses";
import {
  readSuggestion,
  type Suggestion,
  type SuggestSession,
  suggestAddresses,
} from "./address-suggest";
import {
  coChoice,
  coError,
  coInput,
  coLabel,
  coLink,
  coRadio,
  coStrip,
} from "./checkout-frame";

/** An address the location said it delivers to, with what that costs. */
export type DeliveryPlace = {
  address: OrderAddressRequest;
  fee?: Money;
  minimum?: Money;
};
type Checked =
  | { status: "none" }
  | { status: "asking" }
  | { status: "outside" }
  | { status: "failed" };

const fields = [
  ["line1", "Street address", "address-line1", true],
  ["line2", "Apartment, suite or floor (optional)", "address-line2", false],
  ["city", "City", "address-level2", true],
  ["region", "State or region", "address-level1", true],
  ["postalCode", "ZIP or postal code", "postal-code", true],
] as const;
type Typed = Record<(typeof fields)[number][0], string>;
const empty: Typed = {
  line1: "",
  line2: "",
  city: "",
  region: "",
  postalCode: "",
};

const complete = (address: SavedAddress): OrderAddressRequest | undefined =>
  address.line1 && address.city && address.region && address.postalCode
    ? {
        line1: address.line1,
        ...(address.line2 ? { line2: address.line2 } : {}),
        city: address.city,
        region: address.region,
        postalCode: address.postalCode,
        countryCode: address.countryCode ?? "",
      }
    : undefined;

/**
 * Where a delivery goes. The location is asked about the address before the
 * order is priced, so the guest learns here whether it delivers to them and
 * what that costs. A signed-in customer can pick an address they saved.
 */
export function DeliveryAddress({
  locationId,
  countryCode,
  signedIn,
  place,
  onPlace,
  onInstructions,
  onPickup,
  mapsKey,
  start,
}: {
  locationId: string | undefined;
  countryCode: string | undefined;
  signedIn: boolean;
  place: DeliveryPlace | undefined;
  onPlace: (place: DeliveryPlace | undefined) => void;
  /** A saved address carries its own drop-off note; a new one starts with none. */
  onInstructions: (text: string) => void;
  /** Offered when the location also hands orders over. */
  onPickup?: () => void;
  /** Google Maps' browser key, where the restaurant's settings hold one. */
  mapsKey?: string;
  /** The address the guest had checked earlier in this visit. */
  start?: OrderAddressRequest;
}) {
  const id = useId();
  const [saved, setSaved] = useState<SavedAddress[]>([]);
  const [choice, setChoice] = useState<string>("new");
  const [typed, setTyped] = useState<Typed>(empty);
  const [checked, setChecked] = useState<Checked>({ status: "none" });
  const turn = useRef(0);
  const started = useRef(false);

  async function check(address: OrderAddressRequest) {
    if (!locationId) return;
    started.current = true;
    const mine = ++turn.current;
    onPlace(undefined);
    setChecked({ status: "asking" });
    try {
      const { data } = await checkDelivery(locationId, { address });
      if (mine !== turn.current) return;
      if (data.deliverable) {
        setChecked({ status: "none" });
        onPlace({
          address,
          fee: data.deliveryFee,
          minimum: data.minOrderAmount,
        });
      } else setChecked({ status: "outside" });
    } catch {
      if (mine === turn.current) setChecked({ status: "failed" });
    }
  }
  // Kept in a ref so the first load can check an address without re-running.
  const checkNow = useRef(check);
  checkNow.current = check;
  const noteNow = useRef(onInstructions);
  noteNow.current = onInstructions;

  // An address checked earlier in the visit fills the fields and is checked
  // again, once: the fee or the area may have changed since. Not after the
  // guest has checked one here.
  useEffect(() => {
    if (!start || started.current) return;
    setTyped({
      line1: start.line1,
      line2: start.line2 ?? "",
      city: start.city,
      region: start.region,
      postalCode: start.postalCode,
    });
    checkNow.current(start);
  }, [start]);

  useEffect(() => {
    if (!signedIn) {
      setSaved([]);
      return;
    }
    let live = true;
    // As many as the account's own page shows.
    listAddresses({ size: 50 })
      .then(({ data }) => {
        if (!live) return;
        const usable = (data.content ?? []).filter(
          (one) => one.id && complete(one),
        );
        setSaved(usable);
        // The customer's usual address is checked without a press.
        const first = usable.find((one) => one.isDefault) ?? usable[0];
        const address = first && complete(first);
        // Unless the guest already gave an address on this visit.
        if (first?.id && address && !started.current) {
          setChoice(first.id);
          noteNow.current(first.instructions ?? "");
          checkNow.current(address);
        }
      })
      // The list is a shortcut: without it the fields below still work.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [signedIn]);

  const typedAddress = (): OrderAddressRequest | undefined =>
    typed.line1.trim() &&
    typed.city.trim() &&
    typed.region.trim() &&
    typed.postalCode.trim()
      ? {
          line1: typed.line1.trim(),
          ...(typed.line2.trim() ? { line2: typed.line2.trim() } : {}),
          city: typed.city.trim(),
          region: typed.region.trim(),
          postalCode: typed.postalCode.trim(),
          countryCode: countryCode ?? "",
        }
      : undefined;
  const [incomplete, setIncomplete] = useState(false);
  function checkTyped() {
    const address = typedAddress();
    setIncomplete(!address);
    if (address) check(address);
  }
  const onEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    checkTyped();
  };

  // Suggestions under the street field, where the restaurant has a map key.
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const session = useRef<SuggestSession>({});
  const asked = useRef(0);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);
  function closeSuggestions() {
    asked.current++;
    clearTimeout(wait.current);
    setSuggestions([]);
    setActive(-1);
  }
  function suggest(text: string) {
    if (!mapsKey) return;
    closeSuggestions();
    if (text.trim().length < 3) return;
    const mine = asked.current;
    // Not on every keystroke: Google is asked when the typing pauses.
    wait.current = setTimeout(async () => {
      const found = await suggestAddresses(
        mapsKey,
        text,
        countryCode,
        session.current,
      );
      if (mine === asked.current) setSuggestions(found.slice(0, 5));
    }, 250);
  }
  async function pick(suggestion: Suggestion) {
    closeSuggestions();
    const found = await readSuggestion(suggestion, session.current);
    // An address Google cannot split stays as typed, for the guest to finish.
    if (!found) return;
    const next = { ...typed, ...found };
    turn.current++;
    setTyped(next);
    setIncomplete(false);
    check({
      ...found,
      ...(next.line2.trim() ? { line2: next.line2.trim() } : {}),
      countryCode: countryCode ?? "",
    });
  }
  const listed = suggestions.length > 0;
  function onStreetKey(event: KeyboardEvent) {
    if (!listed) return onEnter(event);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(
        (active +
          step +
          suggestions.length +
          (active < 0 && step < 0 ? 1 : 0)) %
          suggestions.length,
      );
    } else if (event.key === "Escape") {
      // Closes the list, not the pop-up the fields may be in.
      event.preventDefault();
      event.stopPropagation();
      closeSuggestions();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const chosen = suggestions[active];
      if (chosen) pick(chosen);
      else {
        closeSuggestions();
        checkTyped();
      }
    }
  }

  return (
    <div className="grid min-w-0 gap-3">
      <p id={`${id}-to`} className="m-0 font-bold text-[14px]">
        Deliver to
      </p>
      {saved.length > 0 && (
        <div
          role="radiogroup"
          aria-labelledby={`${id}-to`}
          className="grid gap-2.5"
        >
          {saved.map((address) => (
            <label key={address.id} className={coChoice}>
              <input
                type="radio"
                name={`${id}-address`}
                className={coRadio}
                checked={choice === address.id}
                onChange={() => {
                  const full = complete(address);
                  if (!address.id || !full) return;
                  setChoice(address.id);
                  // The note belongs to the address: another address, another note.
                  onInstructions(address.instructions ?? "");
                  check(full);
                }}
              />
              <span className="grid">
                <b>{address.label || "Saved address"}</b>
                <span className="text-[14px] text-quiet">
                  {addressLines(address).join(", ")}
                </span>
              </span>
            </label>
          ))}
          <label className={coChoice}>
            <input
              type="radio"
              name={`${id}-address`}
              className={coRadio}
              checked={choice === "new"}
              onChange={() => {
                turn.current++;
                setChoice("new");
                onInstructions("");
                setChecked({ status: "none" });
                onPlace(undefined);
              }}
            />
            <b>A new address</b>
          </label>
        </div>
      )}
      {choice === "new" && (
        <fieldset className="m-0 grid min-w-0 grid-cols-2 gap-3 border-0 p-0">
          <legend className="sr-only">Delivery address</legend>
          {fields.map(([name, words, auto, needed]) => {
            const street = name === "line1" && Boolean(mapsKey);
            return (
              <Fragment key={name}>
                <label
                  className={`${coLabel} ${name === "line1" || name === "line2" ? "col-span-2" : name === "city" ? "col-span-2 @min-[560px]:col-span-1" : ""}`}
                >
                  {words}
                  <input
                    className={coInput}
                    // With suggestions under the field, the browser's own
                    // list would lie on top of them.
                    autoComplete={street ? "off" : auto}
                    maxLength={name === "postalCode" ? 20 : 120}
                    value={typed[name]}
                    aria-required={needed || undefined}
                    aria-invalid={
                      incomplete && needed && !typed[name].trim()
                        ? true
                        : undefined
                    }
                    {...(street
                      ? {
                          role: "combobox",
                          "aria-autocomplete": "list" as const,
                          "aria-expanded": listed,
                          "aria-controls": `${id}-suggestions`,
                          "aria-activedescendant":
                            active >= 0
                              ? `${id}-suggestion-${active}`
                              : undefined,
                          onBlur: closeSuggestions,
                        }
                      : {})}
                    onKeyDown={street ? onStreetKey : onEnter}
                    onChange={(event) => {
                      // A changed address is a new one: it is checked again.
                      turn.current++;
                      setTyped({ ...typed, [name]: event.target.value });
                      setChecked({ status: "none" });
                      if (place) onPlace(undefined);
                      if (street) suggest(event.target.value);
                    }}
                  />
                </label>
                {street && (
                  <div
                    className={`col-span-2 -mt-1.5 overflow-hidden rounded-[calc(var(--sf-r)*0.5)] border border-line bg-card ${listed ? "" : "hidden"}`}
                  >
                    <div
                      id={`${id}-suggestions`}
                      role="listbox"
                      aria-label="Suggested addresses"
                    >
                      {suggestions.map((suggestion, index) => (
                        <div
                          key={suggestion.id}
                          id={`${id}-suggestion-${index}`}
                          role="option"
                          tabIndex={-1}
                          aria-selected={index === active}
                          className="min-h-11 cursor-pointer px-3.5 py-2.5 text-[15px] aria-selected:bg-band hover:bg-band"
                          // Keeps the field focused, so the press is not lost to its blur.
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => pick(suggestion)}
                          onKeyDown={() => {}}
                        >
                          {suggestion.text}
                        </div>
                      ))}
                    </div>
                    <p className="m-0 border-line border-t px-3.5 py-1.5 text-[12px] text-quiet">
                      Suggestions by Google
                    </p>
                  </div>
                )}
              </Fragment>
            );
          })}
          <div className="col-span-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="sf-btn sf-btn-o cursor-pointer"
              disabled={checked.status === "asking"}
              onClick={checkTyped}
            >
              {checked.status === "asking" ? "Checking…" : "Check this address"}
            </button>
          </div>
        </fieldset>
      )}
      <div role="status" className="grid gap-2 empty:hidden">
        {incomplete && choice === "new" && !place && (
          <p className={coError}>
            Enter the street, city, state and ZIP or postal code.
          </p>
        )}
        {checked.status === "asking" && choice !== "new" && (
          <p className="m-0 text-[14px] text-quiet">Checking that address…</p>
        )}
        {place && (
          <p className={`m-0 ${coStrip}`}>
            <b>We deliver here.</b>
            {formatMoney(place.fee ?? {}) &&
              ` Delivery fee ${formatMoney(place.fee ?? {})}.`}
            {formatMoney(place.minimum ?? {}) &&
              ` Smallest order ${formatMoney(place.minimum ?? {})}.`}
          </p>
        )}
        {checked.status === "outside" && (
          <p className={`m-0 ${coStrip}`}>
            <b>That address is outside the area we deliver to.</b> Try another
            address
            {onPickup ? (
              <>
                , or{" "}
                <button type="button" className={coLink} onClick={onPickup}>
                  switch to pickup
                </button>
              </>
            ) : null}
            .
          </p>
        )}
        {checked.status === "failed" && (
          <p className={coError}>
            We could not check that address just now. Please try again.
          </p>
        )}
      </div>
    </div>
  );
}

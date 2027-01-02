"use client";

import { House, MapPin } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useId, useState } from "react";
import {
  createAddress,
  deleteAddress,
  getAddress,
  listAddresses,
  updateAddress,
} from "@/api/generated/endpoints/address-controller/address-controller";
import type { SavedAddress, SavedAddressRequest } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { forgetPlaces } from "@/storefront/ordering/delivery-place";
import {
  accountCard,
  accountHeading,
  accountInput,
  accountLabel,
  accountLink,
  accountPrimary,
  accountQuiet,
  Said,
} from "./account-frame";
import { accountProblem } from "./account-problems";

/** The lines of an address as a person would write it. */
export function addressLines(address: SavedAddress) {
  return [
    [address.line1, address.line2].filter(Boolean).join(", "),
    [address.city, address.region, address.postalCode]
      .filter(Boolean)
      .join(", "),
  ].filter(Boolean);
}

type Editing = { address?: SavedAddress; version?: string };

const blank = (value: FormDataEntryValue | null) => {
  const text = String(value ?? "").trim();
  return text === "" ? undefined : text;
};

function AddressForm({
  editing,
  countryCode,
  onDone,
  onCancel,
  onStale,
}: {
  editing: Editing;
  countryCode: string;
  onDone: (said: string) => void;
  onCancel: () => void;
  /** Someone else changed it: here is the latest, to change again. */
  onStale: (latest: Editing | undefined) => void;
}) {
  const { address, version } = editing;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const id = useId();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const request: SavedAddressRequest = {
      label: blank(form.get("label")),
      line1: blank(form.get("line1")) ?? "",
      line2: blank(form.get("line2")),
      city: blank(form.get("city")) ?? "",
      region: blank(form.get("region")) ?? "",
      postalCode: blank(form.get("postalCode")) ?? "",
      countryCode: address?.countryCode ?? countryCode,
      instructions: blank(form.get("instructions")),
      isDefault: form.get("isDefault") === "on",
    };
    setBusy(true);
    setProblem(undefined);
    try {
      if (address?.id)
        await updateAddress(address.id, request, { "If-Match": version ?? "" });
      else await createAddress(request);
      onDone(address ? "Address saved." : "Address added.");
    } catch (error) {
      setProblem(accountProblem(error));
      if (
        address?.id &&
        error instanceof ApiProblem &&
        (error.status === 412 || error.status === 404)
      ) {
        const latest = await getAddress(address.id).catch(() => undefined);
        onStale(
          latest && {
            address: latest.data,
            version: latest.headers.get("ETag") ?? undefined,
          },
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const field = (
    name: keyof SavedAddress & string,
    label: string,
    more: { required?: boolean; maxLength: number; autoComplete?: string },
  ) => (
    <label className={accountLabel}>
      {label}
      <input
        name={name}
        className={accountInput}
        defaultValue={(address?.[name] as string | undefined) ?? ""}
        {...more}
      />
    </label>
  );

  return (
    <form
      // A newer version of the address starts the form again with it.
      key={version}
      onSubmit={save}
      aria-labelledby={`${id}-h`}
      className="grid gap-4 border-line border-t pt-4"
    >
      <h3 id={`${id}-h`} className="sf-h m-0 text-[18px]">
        {address ? "Edit address" : "Add an address"}
      </h3>
      {field("label", "Name for this address (optional)", { maxLength: 50 })}
      {field("line1", "Street address", {
        required: true,
        maxLength: 200,
        autoComplete: "address-line1",
      })}
      {field("line2", "Apartment, suite or floor (optional)", {
        maxLength: 200,
        autoComplete: "address-line2",
      })}
      <div className="grid gap-4 sm:grid-cols-3">
        {field("city", "City", {
          required: true,
          maxLength: 100,
          autoComplete: "address-level2",
        })}
        {field("region", "State or region", {
          required: true,
          maxLength: 100,
          autoComplete: "address-level1",
        })}
        {field("postalCode", "Postal code", {
          required: true,
          maxLength: 20,
          autoComplete: "postal-code",
        })}
      </div>
      {field("instructions", "Delivery instructions (optional)", {
        maxLength: 500,
      })}
      <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5">
        <input
          type="checkbox"
          name="isDefault"
          className="size-5"
          defaultChecked={address?.isDefault ?? false}
        />
        Use as my default address
      </label>
      <Said text={problem} />
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy} className={accountPrimary}>
          {busy ? "Saving…" : "Save address"}
        </button>
        <button type="button" className={accountQuiet} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** The customer's saved delivery addresses: add, edit, remove, default. */
export function Addresses({ countryCode }: { countryCode: string }) {
  const [addresses, setAddresses] = useState<SavedAddress[]>();
  const [unread, setUnread] = useState<"failed" | "unconfirmed">();
  const [editing, setEditing] = useState<Editing>();
  const [said, setSaid] = useState<{ ok: boolean; text: string }>();
  const [busyId, setBusyId] = useState<string>();
  const id = useId();

  const read = useCallback(async () => {
    try {
      const { data } = await listAddresses({ size: 50 });
      setAddresses(data.content ?? []);
      setUnread(undefined);
    } catch (error) {
      // The backend keeps addresses for confirmed email addresses only.
      setUnread(
        error instanceof ApiProblem && error.code === "EMAIL_NOT_VERIFIED"
          ? "unconfirmed"
          : "failed",
      );
    }
  }, []);
  useEffect(() => {
    void read();
  }, [read]);

  async function edit(address: SavedAddress) {
    if (!address.id) return;
    setSaid(undefined);
    setBusyId(address.id);
    try {
      const { data, headers } = await getAddress(address.id);
      setEditing({ address: data, version: headers.get("ETag") ?? undefined });
    } catch (error) {
      setSaid({ ok: false, text: accountProblem(error) });
      void read();
    } finally {
      setBusyId(undefined);
    }
  }

  async function remove(address: SavedAddress) {
    if (!address.id) return;
    setSaid(undefined);
    setBusyId(address.id);
    try {
      await deleteAddress(address.id);
      // Checkout may have kept it for this visit.
      forgetPlaces();
      setSaid({ ok: true, text: "Address removed." });
    } catch (error) {
      // Already gone is what was asked for.
      if (!(error instanceof ApiProblem && error.status === 404))
        setSaid({ ok: false, text: accountProblem(error) });
    } finally {
      setBusyId(undefined);
      void read();
    }
  }

  return (
    <section aria-labelledby={`${id}-h`} className={`${accountCard} gap-2!`}>
      <h2 id={`${id}-h`} className={accountHeading}>
        Saved addresses
      </h2>
      {unread === "failed" && (
        <Said text="We could not read your addresses. Reload the page to try again." />
      )}
      {unread === "unconfirmed" && (
        <p className="m-0 text-quiet">
          Confirm your email address to save addresses here: use the link in the
          email we sent you.
        </p>
      )}
      {addresses?.length === 0 && !editing && (
        <p className="m-0 text-quiet">
          No saved addresses yet. Add one to check out faster on delivery
          orders.
        </p>
      )}
      {addresses && addresses.length > 0 && (
        <ul className="m-0 grid list-none p-0">
          {addresses.map((address) => {
            const name = address.label ?? address.line1 ?? "address";
            return (
              <li
                key={address.id}
                data-address
                className="flex flex-wrap items-center gap-3 border-line border-b py-3.5"
              >
                <span
                  aria-hidden
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-band text-brand"
                >
                  {address.isDefault ? (
                    <House className="size-[18px]" />
                  ) : (
                    <MapPin className="size-[18px]" />
                  )}
                </span>
                <div className="grid min-w-0 flex-1 gap-0.5 [overflow-wrap:anywhere]">
                  <span className="flex flex-wrap items-center gap-2 font-bold">
                    {address.label ?? address.line1}
                    {address.isDefault && (
                      <span className="rounded-full bg-band px-2.5 py-0.5 font-bold text-[12px] uppercase tracking-[0.04em]">
                        Default
                      </span>
                    )}
                  </span>
                  {addressLines(address).map((line) => (
                    <span key={line} className="text-[15px] text-quiet">
                      {line}
                    </span>
                  ))}
                  {address.instructions && (
                    <span className="text-[14px] text-quiet">
                      {address.instructions}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    className={`${accountQuiet} min-h-[44px]`}
                    disabled={busyId === address.id}
                    onClick={() => void edit(address)}
                  >
                    Edit<span className="sr-only"> {name}</span>
                  </button>
                  <button
                    type="button"
                    className={`${accountQuiet} min-h-[44px]`}
                    disabled={busyId === address.id}
                    onClick={() => void remove(address)}
                  >
                    Remove<span className="sr-only"> {name}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Said ok={said?.ok} text={said?.text} />
      {editing ? (
        <AddressForm
          editing={editing}
          countryCode={countryCode}
          onCancel={() => setEditing(undefined)}
          onDone={(text) => {
            setEditing(undefined);
            setSaid({ ok: true, text });
            void read();
          }}
          onStale={(latest) => {
            // Removed elsewhere: nothing left to edit.
            if (!latest) setEditing(undefined);
            else setEditing(latest);
            void read();
          }}
        />
      ) : unread === "unconfirmed" ? null : (
        <button
          type="button"
          className={`${accountLink} justify-self-start [font-size:inherit]!`}
          onClick={() => {
            setSaid(undefined);
            setEditing({});
          }}
        >
          <span aria-hidden>+ </span>Add an address
        </button>
      )}
    </section>
  );
}

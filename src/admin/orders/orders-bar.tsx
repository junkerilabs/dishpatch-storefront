"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  closeLocationEarly,
  getGetAdminLocationQueryKey,
  reopenLocation,
  useGetAdminLocation,
} from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import { useListPrinters } from "@/api/generated/endpoints/printer-controller/printer-controller";
import { useGetPrinterSettings } from "@/api/generated/endpoints/printer-settings-controller/printer-settings-controller";
import { getListLocationsQueryKey } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import type { OrderSummaryResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Button } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import { useScreenLocation } from "../locations";
import { atLeast } from "../permissions";
import {
  claimUnrung,
  newOrderIds,
  type PauseChoice,
  pauseChoices,
  pausedUntil,
  pauseUntil,
  printerLine,
  printsEachTicket,
  titleWithCount,
  untilWords,
} from "./order-alerts";
import { pressedBefore, ring, unlockSound } from "./order-sound";

const soundKey = "dp-order-sound";
/** How often the pause and the printers are asked about again. */
const stateEveryMs = 30_000;

/** Why sound that is switched on cannot play yet. */
type Held = "press" | "browser" | undefined;

/**
 * The switch for the new-order sound. The choice is kept on this device. A
 * browser plays sound only after a press, so after a reload the sound waits
 * for the first one and says so.
 */
function useOrderSound() {
  const [on, setOn] = useState(false);
  const [held, setHeld] = useState<Held>();

  useEffect(() => {
    let wanted = false;
    try {
      wanted = localStorage.getItem(soundKey) === "1";
    } catch {
      // No storage: the switch starts off.
    }
    if (!wanted) return;
    setOn(true);
    let live = true;
    const unlock = async () => {
      const ok = await unlockSound();
      if (live) setHeld(ok ? undefined : "browser");
    };
    if (pressedBefore()) {
      void unlock();
      return () => {
        live = false;
      };
    }
    setHeld("press");
    const events = ["pointerdown", "keydown"] as const;
    const pressed = () => {
      for (const event of events) document.removeEventListener(event, pressed);
      void unlock();
    };
    for (const event of events) document.addEventListener(event, pressed);
    return () => {
      live = false;
      for (const event of events) document.removeEventListener(event, pressed);
    };
  }, []);

  async function toggle() {
    const next = !on;
    setOn(next);
    try {
      if (next) localStorage.setItem(soundKey, "1");
      else localStorage.removeItem(soundKey);
    } catch {
      // The choice then lasts until the page is closed.
    }
    if (!next) return setHeld(undefined);
    const ok = await unlockSound();
    setHeld(ok ? undefined : "browser");
    // So the kitchen knows what to listen for.
    if (ok) ring();
  }
  return { on, held, toggle, sounding: on && !held };
}

/** Keeps the screen awake while the list is open, where the device allows. */
function useAwake() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let live = true;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const got = await navigator.wakeLock.request("screen");
        if (live) lock = got;
        else void got.release();
      } catch {
        // Battery saver, or the device says no: the screen sleeps as usual.
      }
    };
    void ask();
    // The lock is dropped whenever the tab is hidden.
    document.addEventListener("visibilitychange", ask);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => {});
    };
  }, []);
}

/**
 * The line above the list: the sound for new orders, whether online orders
 * are paused, the kitchen printer, and the pause itself.
 */
export function OrdersBar({
  orders,
  loaded,
}: {
  /** The open orders as the backend last gave them. */
  orders: readonly OrderSummaryResponse[];
  /** False until that list is this location's own answer. */
  loaded: boolean;
}) {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const manager = atLeast(profile, "MANAGER");
  const { locationId, location } = useScreenLocation();
  const queries = useQueryClient();
  const sound = useOrderSound();
  useAwake();

  // A new order sounds once: here only if no other tab took it first.
  const fresh = newOrderIds(orders);
  const seen = useRef<Set<string>>(undefined);
  const key = fresh.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the new orders
  useEffect(() => {
    if (!loaded) return;
    // The orders already waiting when the list opens are not news.
    const first = seen.current === undefined;
    seen.current ??= new Set();
    const known = seen.current;
    const arrived = fresh.filter((id) => !known.has(id));
    for (const id of arrived) known.add(id);
    if (first || arrived.length === 0 || !sound.sounding) return;
    void claimUnrung(arrived).then((mine) => {
      if (mine.length > 0) ring();
    });
  }, [key, loaded, sound.sounding]);

  const count = fresh.length;
  useEffect(() => {
    document.title = titleWithCount(document.title, count);
    return () => {
      document.title = titleWithCount(document.title, 0);
    };
  }, [count]);

  const admin = useGetAdminLocation(locationId ?? "", {
    query: {
      enabled: manager && Boolean(locationId),
      refetchInterval: stateEveryMs,
    },
  });
  const printers = useListPrinters(
    locationId ?? "",
    { size: 20 },
    {
      query: {
        enabled: Boolean(locationId),
        refetchInterval: stateEveryMs,
        retry: false,
      },
    },
  );
  // Managers and owners read the print settings; the backend refuses staff.
  const printing = useGetPrinterSettings(locationId ?? "", {
    query: { enabled: Boolean(locationId) && manager, retry: false },
  });

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const firstChoice = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (choosing) firstChoice.current?.focus();
  }, [choosing]);

  async function change(choice: PauseChoice | "open") {
    if (!locationId || busy) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const answer =
        choice === "open"
          ? await reopenLocation(locationId)
          : await closeLocationEarly(locationId, {
              until: pauseUntil(choice, new Date(), {
                ...location,
                timeZone: admin.data?.data.timeZone ?? location?.timeZone,
              }).toISOString(),
            });
      queries.setQueryData(getGetAdminLocationQueryKey(locationId), answer);
      setNow(Date.now());
      setChoosing(false);
      // The shell's "Open now" line and the guest's site read this.
      void queries.invalidateQueries({
        queryKey: getListLocationsQueryKey().slice(0, 1),
      });
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  const place = admin.data?.data;
  const zone = place?.timeZone ?? location?.timeZone;
  const until = pausedUntil(place?.closedUntil, now);
  const printer = printers.data
    ? printerLine(
        printers.data.data.content ?? [],
        printing.data ? printsEachTicket(printing.data.data) : undefined,
      )
    : undefined;
  const taking = until
    ? undefined
    : place?.acceptingOrders === false
      ? "Online orders are switched off for this location"
      : place?.autoAcceptOrders
        ? "Orders are accepted as they come in"
        : place
          ? "Taking online orders"
          : undefined;

  return (
    <>
      {failure ? (
        <ProblemNotice
          title={
            until
              ? "Online orders are still paused"
              : "Online orders were not paused"
          }
          error={failure}
          onRetry={() => setFailure(undefined)}
        />
      ) : null}
      <Card
        aria-label="Sound, pause and printer"
        className="flex flex-wrap items-center gap-x-5 gap-y-2 py-1.5 pr-2 pl-4"
      >
        <span className="inline-flex items-center gap-1 font-semibold">
          Sound for new orders
          <Switch
            label="Sound for new orders"
            checked={sound.on}
            aria-describedby={sound.held ? "orders-sound-held" : undefined}
            onClick={() => void sound.toggle()}
          />
        </span>
        <p role="status" className="text-mut min-w-0 flex-[1_1_200px] text-sm">
          {sound.held ? (
            <span id="orders-sound-held" className="text-warntx font-bold">
              {sound.held === "press"
                ? "Sound is blocked until you press somewhere on this page. "
                : "This browser is not letting the page play sound. Check that the tab is not muted. "}
            </span>
          ) : null}
          {!locationId ? (
            "Choose a location to pause its online orders or see its printer."
          ) : (
            <>
              {until ? (
                <b className="text-ink">
                  Online orders are paused until {untilWords(until, now, zone)}
                </b>
              ) : (
                taking
              )}
              {printer ? (
                <>
                  {until || taking ? " · " : ""}
                  <span
                    className={
                      printer.trouble ? "text-badtx font-bold" : undefined
                    }
                  >
                    {until || taking
                      ? printer.text
                      : printer.text.replace(/^./, (letter) =>
                          letter.toUpperCase(),
                        )}
                  </span>
                </>
              ) : null}
            </>
          )}
        </p>
        {!manager || !locationId || !place ? null : until ? (
          <Button variant="dark" busy={busy} onClick={() => change("open")}>
            Open again
          </Button>
        ) : choosing ? (
          <fieldset
            className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0"
            aria-busy={busy || undefined}
          >
            <legend className="sr-only">Pause online orders for</legend>
            {pauseChoices.map(([choice, label], index) => (
              <Button
                key={choice}
                ref={index === 0 ? firstChoice : undefined}
                variant="danger"
                small
                onClick={() => change(choice)}
              >
                {label}
              </Button>
            ))}
            <Button variant="ghost" small onClick={() => setChoosing(false)}>
              Cancel
            </Button>
          </fieldset>
        ) : (
          <Button variant="danger" onClick={() => setChoosing(true)}>
            Pause online orders
          </Button>
        )}
      </Card>
    </>
  );
}

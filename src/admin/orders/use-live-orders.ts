"use client";

import { onlineManager } from "@tanstack/react-query";
import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
} from "react";
import { followOrders } from "@/api/follow-orders";

/**
 * Each location is a connection of its own, and the backend gives a person
 * ten in all. A screen that shows more locations than this keeps asking.
 */
export const mostFollowed = 3;
/** A burst of changes, such as those missed while away, is read once. */
const gatherMs = 100;

/**
 * Calls `onNews` as soon as an order at one of the locations changes. The
 * answer says whether it can: true once every location is being followed.
 */
export function useLiveOrders(
  locationIds: readonly string[],
  onNews: () => void,
) {
  const online = useSyncExternalStore(
    (changed) => onlineManager.subscribe(changed),
    () => onlineManager.isOnline(),
    () => true,
  );
  const [live, setLive] = useState<ReadonlySet<string>>(new Set());
  const news = useEffectEvent(onNews);
  const key =
    online && locationIds.length <= mostFollowed ? locationIds.join(",") : "";
  useEffect(() => {
    if (!key) return;
    const leaving = new AbortController();
    let gathering: ReturnType<typeof setTimeout> | undefined;
    for (const id of key.split(","))
      void followOrders(
        id,
        {
          onNews: () => {
            gathering ??= setTimeout(() => {
              gathering = undefined;
              news();
            }, gatherMs);
          },
          onLive: (now) =>
            setLive((before) => {
              const after = new Set(before);
              if (now) after.add(id);
              else after.delete(id);
              return after;
            }),
        },
        leaving.signal,
      );
    return () => {
      leaving.abort();
      clearTimeout(gathering);
      setLive(new Set());
    };
  }, [key]);
  return key !== "" && key.split(",").every((id) => live.has(id));
}

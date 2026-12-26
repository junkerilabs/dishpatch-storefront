"use client";

import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { move } from "./menu-rules";

type Entry = { id?: string; name?: string };

/** How long after the last arrow key the new order is saved. */
export const keyPause = 600;

/**
 * Lets a list be put in a new order by dragging a row's handle or, with the
 * handle focused, by the arrow keys. The list on screen changes at once; the
 * whole new order is then saved in one go. If saving fails the list goes back
 * to the saved order.
 */
export function useReorder<T extends Entry>({
  items,
  onSave,
  disabled = false,
}: {
  /** The saved order. */
  items: readonly T[];
  /** Saves every id in its new order. */
  onSave: (ids: string[]) => Promise<unknown>;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string[]>();
  const [dragging, setDragging] = useState<string>();
  const [said, setSaid] = useState("");
  const [saving, setSaving] = useState(false);
  const container = useRef<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const refocus = useRef<string>(undefined);
  const latest = useRef({ draft, onSave });
  latest.current = { draft, onSave };

  const byId = new Map(items.map((item) => [item.id ?? "", item]));
  // A draft is only good for the list it was made from.
  const usable =
    draft && draft.length === items.length && draft.every((id) => byId.has(id));
  const order = usable ? draft.map((id) => byId.get(id) as T) : [...items];
  const ids = order.map((item) => item.id ?? "");

  async function save() {
    clearTimeout(timer.current);
    const next = latest.current.draft;
    if (!next) return;
    setSaving(true);
    try {
      await latest.current.onSave(next);
    } catch {
      // The caller shows why. The list goes back to the saved order.
    } finally {
      setSaving(false);
      setDraft((current) => (current === next ? undefined : current));
    }
  }
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => () => clearTimeout(timer.current), []);

  // Moving a row in the page can take the focus off its handle.
  useLayoutEffect(() => {
    const id = refocus.current;
    if (!id) return;
    refocus.current = undefined;
    container.current
      ?.querySelector<HTMLElement>(`[data-reorder-handle="${CSS.escape(id)}"]`)
      ?.focus();
  });

  function place(id: string, to: number) {
    const from = ids.indexOf(id);
    if (from === -1 || to === from || to < 0 || to >= ids.length) return false;
    setDraft(move(ids, from, to));
    return true;
  }

  function onKeyDown(event: KeyboardEvent, item: T) {
    if (disabled || saving) return;
    const id = item.id ?? "";
    const from = ids.indexOf(id);
    const to =
      event.key === "ArrowUp"
        ? from - 1
        : event.key === "ArrowDown"
          ? from + 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? ids.length - 1
              : undefined;
    if (to === undefined) return;
    event.preventDefault();
    if (!place(id, to)) return;
    refocus.current = id;
    setSaid(`${item.name ?? "Row"} moved to ${to + 1} of ${ids.length}.`);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveRef.current(), keyPause);
  }

  function rowAt(y: number) {
    const rows = [
      ...(container.current?.querySelectorAll<HTMLElement>(
        "[data-reorder-row]",
      ) ?? []),
    ];
    for (const [index, row] of rows.entries()) {
      const box = row.getBoundingClientRect();
      if (y < box.bottom || index === rows.length - 1) return index;
    }
    return -1;
  }

  function onPointerDown(event: PointerEvent<HTMLElement>, item: T) {
    if (disabled || saving || event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    clearTimeout(timer.current);
    setDragging(item.id);
  }
  function onPointerMove(event: PointerEvent<HTMLElement>, item: T) {
    if (dragging !== item.id) return;
    const to = rowAt(event.clientY);
    if (to !== -1) place(item.id ?? "", to);
  }
  function onPointerUp(_event: PointerEvent<HTMLElement>, item: T) {
    if (dragging !== item.id) return;
    setDragging(undefined);
    if (latest.current.draft) {
      const to = latest.current.draft.indexOf(item.id ?? "");
      setSaid(
        `${item.name ?? "Row"} moved to ${to + 1} of ${latest.current.draft.length}.`,
      );
      void save();
    }
  }
  function onPointerCancel() {
    setDragging(undefined);
    setDraft(undefined);
  }

  return {
    /** The list as it should be shown now. */
    order,
    /** Put on the element that holds the rows. */
    container,
    /** The id of the row being dragged. */
    dragging,
    saving,
    /** What just happened, for a screen reader's live region. */
    said,
    /** Put on each row's handle button. */
    handle: (item: T) => ({
      "data-reorder-handle": item.id,
      disabled: disabled || undefined,
      onKeyDown: (event: KeyboardEvent) => onKeyDown(event, item),
      onPointerDown: (event: PointerEvent<HTMLElement>) =>
        onPointerDown(event, item),
      onPointerMove: (event: PointerEvent<HTMLElement>) =>
        onPointerMove(event, item),
      onPointerUp: (event: PointerEvent<HTMLElement>) =>
        onPointerUp(event, item),
      onPointerCancel,
    }),
  };
}

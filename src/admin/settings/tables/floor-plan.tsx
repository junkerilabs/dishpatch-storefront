"use client";

import { cn } from "cn";
import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import {
  chairsOf,
  draggedTo,
  floorOf,
  onPlan,
  type PlanTable,
  type Size,
  sizeOf,
  stepped,
  tableLimits,
} from "./table-rules";

/** How far a key moves a table, in hundredths of a usual room's plan. */
const STEP = 2;

const keys: Record<string, [-1 | 0 | 1, -1 | 0 | 1]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;

const stepIn = (side: number) => Math.max(1, Math.round((STEP * 100) / side));

/**
 * The room from above. Tables are dragged, or moved with the arrow keys. The
 * chosen one has a corner to make it larger or smaller by, in the same ways.
 */
export function FloorPlan({
  label,
  room,
  tables,
  chosen,
  sizes,
  onChoose,
  onChange,
}: {
  label: string;
  room: Size;
  tables: readonly PlanTable[];
  chosen: string | undefined;
  /** Whether tables can be made larger and smaller. */
  sizes: boolean;
  onChoose: (key: string) => void;
  /** It was let go at another place, or in another size. */
  onChange: (key: string, change: Partial<PlanTable>) => void;
}) {
  const board = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{
    key: string;
    by: "table" | "corner";
    /** From the pointer to the table's middle, or to its corner. */
    off: { x: number; y: number };
    at: PlanTable;
  }>();
  const floor = floorOf(room);
  /** What is set in parts of the plan's width stays as large in any room. */
  const across = room.width / 100;
  /** A larger room fits the card until its tables are too small to read. */
  const leastWidth =
    room.width <= 100 ? 6 * room.width : Math.max(600, 4.8 * room.width);

  /** Where a pointer is, in hundredths of the plan. */
  function placeOf({ clientX, clientY }: PointerEvent) {
    const box = board.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return { x: 0, y: 0 };
    return {
      x: ((clientX - box.left) / box.width) * 100,
      y: ((clientY - box.top) / box.height) * 100,
    };
  }
  /** The far corner of a table, in hundredths of the plan. */
  function cornerOf(table: PlanTable) {
    const { width, height } = sizeOf(table);
    return {
      x: table.x + (width / 2 / floor.width) * 100,
      y: table.y + (height / 2 / floor.height) * 100,
    };
  }
  const held = (table: PlanTable, by: "table" | "corner") => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const pointer = placeOf(event);
      const from = by === "table" ? table : cornerOf(table);
      onChoose(table.key);
      setDrag({
        key: table.key,
        by,
        off: { x: from.x - pointer.x, y: from.y - pointer.y },
        at: table,
      });
    },
    onPointerMove: (event: PointerEvent) => {
      if (drag?.key !== table.key || drag.by !== by) return;
      const pointer = placeOf(event);
      const to = { x: pointer.x + drag.off.x, y: pointer.y + drag.off.y };
      setDrag({
        ...drag,
        at:
          by === "table"
            ? { ...table, ...onPlan(table, to, room) }
            : draggedTo(
                table,
                {
                  x: (to.x * floor.width) / 100,
                  y: (to.y * floor.height) / 100,
                },
                room,
              ),
      });
    },
    onPointerUp: () => {
      if (drag?.key !== table.key || drag.by !== by) return;
      const { x, y, width, height } = drag.at;
      setDrag(undefined);
      if (by === "table") {
        if (x !== table.x || y !== table.y) onChange(table.key, { x, y });
      } else if (width !== table.width || height !== table.height)
        onChange(table.key, { x, y, width, height });
    },
    onPointerCancel: () => setDrag(undefined),
  });
  const moveBy = (table: PlanTable, event: KeyboardEvent) => {
    const by = keys[event.key];
    if (!by) return;
    event.preventDefault();
    onChange(
      table.key,
      onPlan(
        table,
        {
          x: table.x + by[0] * stepIn(room.width),
          y: table.y + by[1] * stepIn(room.height),
        },
        room,
      ),
    );
  };
  const sizeBy = (table: PlanTable, event: KeyboardEvent) => {
    const by = keys[event.key];
    if (!by) return;
    event.preventDefault();
    const sides =
      table.shape === "ROUND"
        ? (["width", "height"] as const)
        : ([by[0] ? "width" : "height"] as const);
    onChange(
      table.key,
      stepped(
        table,
        by[0] + by[1] > 0 ? 1 : -1,
        tableLimits(table, room),
        sides,
      ),
    );
  };
  const picked = sizes ? tables.find(({ key }) => key === chosen) : undefined;
  const corner =
    picked && cornerOf(drag?.key === picked.key ? drag.at : picked);

  return (
    <div className="bg-soft overflow-x-auto">
      <p id="table-move-help" className="sr-only">
        Drag the table to place it, or move it with the arrow keys.
      </p>
      <p id="table-size-help" className="sr-only">
        Drag the corner, or press the arrow keys.
      </p>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot hold what stands anywhere in it */}
      <div
        ref={board}
        role="group"
        aria-label={label}
        className="bg-paper relative mx-auto [container-type:inline-size]"
        style={{
          width: `max(${leastWidth}px, min(100%, ${room.width}%))`,
          aspectRatio: `${floor.width} / ${floor.height}`,
          backgroundImage:
            "linear-gradient(var(--color-line) 1px, transparent 1px), linear-gradient(90deg, var(--color-line) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      >
        {tables.map((table) => {
          const moved = drag?.key === table.key;
          const shown = moved ? drag.at : table;
          const { x, y } = shown;
          const { width, height } = sizeOf(shown);
          const round = table.shape === "ROUND";
          return (
            <button
              key={table.key}
              type="button"
              aria-label={`Table ${table.name || "without a name"}, ${table.seats} ${table.seats === 1 ? "seat" : "seats"}`}
              aria-pressed={chosen === table.key}
              aria-describedby="table-move-help"
              className={cn(
                "bg-card absolute flex cursor-grab touch-none flex-col border-2 text-left select-none",
                round
                  ? "items-center justify-center rounded-full text-center"
                  : "justify-between rounded-lg",
                chosen === table.key ? "border-accd z-5" : "border-[#CFC6B4]",
                moved && "z-10 cursor-grabbing shadow-lg",
              )}
              style={{
                left: percent(x, 100),
                top: percent(y, 100),
                width: percent(width, floor.width),
                height: percent(height, floor.height),
                padding: `${1.2 / across}%`,
                transform: "translate(-50%, -50%)",
              }}
              {...held(table, "table")}
              onKeyDown={(event) => moveBy(table, event)}
              onClick={() => onChoose(table.key)}
            >
              {chairsOf(shown).map((chair) => (
                <span
                  key={`${chair.x} ${chair.y}`}
                  className="absolute rounded-[3px] bg-[#C9BFAA]"
                  style={{
                    left: percent(chair.x, 100),
                    top: percent(chair.y, 100),
                    width: `${2.6 / across}cqw`,
                    height: `${0.8 / across}cqw`,
                    transform: `translate(-50%, -50%) rotate(${chair.turn}deg)`,
                  }}
                />
              ))}
              <b
                className="block w-full truncate leading-tight"
                style={{ fontSize: `clamp(14px, ${2.9 / across}cqw, 24px)` }}
              >
                {table.name || "?"}
              </b>
              <span
                className="leading-tight font-semibold whitespace-nowrap"
                style={{ fontSize: `clamp(11px, ${1.9 / across}cqw, 15px)` }}
              >
                {table.seats} {table.seats === 1 ? "seat" : "seats"}
              </span>
            </button>
          );
        })}
        {picked && corner ? (
          <button
            type="button"
            aria-label={`Size of table ${picked.name || "without a name"}`}
            aria-describedby="table-size-help"
            className="absolute z-20 flex size-11 cursor-nwse-resize touch-none items-center justify-center rounded-full border-0 bg-transparent p-0"
            style={{
              left: percent(corner.x, 100),
              top: percent(corner.y, 100),
              transform: "translate(-50%, -50%)",
            }}
            {...held(picked, "corner")}
            onKeyDown={(event) => sizeBy(picked, event)}
          >
            <span className="bg-accd border-card block size-[18px] rounded-full border-2 shadow" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

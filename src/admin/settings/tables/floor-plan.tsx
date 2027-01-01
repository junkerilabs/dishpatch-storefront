"use client";

import { cn } from "cn";
import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { chairsOf, onPlan, type PlanTable, plan, sizeOf } from "./table-rules";

/** How far a key moves a table, in hundredths of the plan. */
const STEP = 2;

const keys: Record<string, [number, number]> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;

/** The room from above. Tables are dragged, or moved with the arrow keys. */
export function FloorPlan({
  label,
  tables,
  chosen,
  onChoose,
  onMove,
}: {
  label: string;
  tables: readonly PlanTable[];
  chosen: string | undefined;
  onChoose: (key: string) => void;
  /** It was let go at another place. */
  onMove: (key: string, place: { x: number; y: number }) => void;
}) {
  const board = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{
    key: string;
    /** From the pointer to the table's middle. */
    off: { x: number; y: number };
    at: { x: number; y: number };
  }>();

  /** Where a pointer is, in hundredths of the plan. */
  function placeOf({ clientX, clientY }: PointerEvent) {
    const box = board.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return { x: 0, y: 0 };
    return {
      x: ((clientX - box.left) / box.width) * 100,
      y: ((clientY - box.top) / box.height) * 100,
    };
  }
  const handle = (table: PlanTable) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const { x, y } = placeOf(event);
      onChoose(table.key);
      setDrag({
        key: table.key,
        off: { x: table.x - x, y: table.y - y },
        at: table,
      });
    },
    onPointerMove: (event: PointerEvent) => {
      if (drag?.key !== table.key) return;
      const { x, y } = placeOf(event);
      const at = onPlan(table, { x: x + drag.off.x, y: y + drag.off.y });
      setDrag({ ...drag, at });
    },
    onPointerUp: () => {
      if (drag?.key !== table.key) return;
      const { x, y } = drag.at;
      setDrag(undefined);
      if (x !== table.x || y !== table.y) onMove(table.key, { x, y });
    },
    onPointerCancel: () => setDrag(undefined),
    onKeyDown: (event: KeyboardEvent) => {
      const by = keys[event.key];
      if (!by) return;
      event.preventDefault();
      onMove(
        table.key,
        onPlan(table, { x: table.x + by[0], y: table.y + by[1] }),
      );
    },
    onClick: () => onChoose(table.key),
  });

  return (
    <div className="overflow-x-auto">
      <p id="table-move-help" className="sr-only">
        Drag the table to place it, or move it with the arrow keys.
      </p>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot hold what stands anywhere in it */}
      <div
        ref={board}
        role="group"
        aria-label={label}
        className="bg-paper relative min-w-[600px] [container-type:inline-size]"
        style={{
          aspectRatio: `${plan.width} / ${plan.height}`,
          backgroundImage:
            "linear-gradient(var(--color-line) 1px, transparent 1px), linear-gradient(90deg, var(--color-line) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      >
        {tables.map((table) => {
          const { width, height } = sizeOf(table);
          const held = drag?.key === table.key;
          const { x, y } = held ? drag.at : table;
          const round = table.shape === "ROUND";
          return (
            <button
              key={table.key}
              type="button"
              aria-label={`Table ${table.name || "without a name"}, ${table.seats} ${table.seats === 1 ? "seat" : "seats"}`}
              aria-pressed={chosen === table.key}
              aria-describedby="table-move-help"
              className={cn(
                "bg-card absolute flex cursor-grab touch-none flex-col border-2 p-[1.2%] text-left select-none",
                round
                  ? "items-center justify-center rounded-full text-center"
                  : "justify-between rounded-lg",
                chosen === table.key ? "border-accd" : "border-[#CFC6B4]",
                held && "z-10 cursor-grabbing shadow-lg",
              )}
              style={{
                left: percent(x, 100),
                top: percent(y, 100),
                width: percent(width, plan.width),
                height: percent(height, plan.height),
                transform: "translate(-50%, -50%)",
              }}
              {...handle(table)}
            >
              {chairsOf(table).map((chair) => (
                <span
                  key={`${chair.x} ${chair.y}`}
                  className="absolute h-[0.8cqw] w-[2.6cqw] rounded-[3px] bg-[#C9BFAA]"
                  style={{
                    left: percent(chair.x, 100),
                    top: percent(chair.y, 100),
                    transform: `translate(-50%, -50%) rotate(${chair.turn}deg)`,
                  }}
                />
              ))}
              <b className="block w-full truncate text-[clamp(14px,2.9cqw,24px)] leading-tight">
                {table.name || "?"}
              </b>
              <span className="text-[clamp(11px,1.9cqw,15px)] leading-tight font-semibold">
                {table.seats} {table.seats === 1 ? "seat" : "seats"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

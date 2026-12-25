import { cn } from "cn";
import type { ComponentProps } from "react";

/** An on/off switch, from dp-core.mjs ".sw". The label says what it switches. */
export function Switch({
  label,
  checked,
  className,
  ...props
}: Omit<ComponentProps<"button">, "role" | "type"> & {
  label: string;
  checked: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={cn(
        "relative h-11 w-12 flex-none cursor-pointer border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-60",
        "before:absolute before:top-[9px] before:left-0.5 before:h-[26px] before:w-11 before:rounded-full before:bg-[#8F8679] before:content-['']",
        checked && "before:bg-ok",
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          "absolute top-3 left-[5px] size-5 rounded-full bg-white shadow-[0_1px_3px_#0000004D]",
          checked && "left-[23px]",
        )}
      />
    </button>
  );
}

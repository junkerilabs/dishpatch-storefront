import { cn } from "cn";
import { type ComponentProps, type ReactNode, useId } from "react";

/** A text input, from dp-core.mjs ".in". */
export const inputClass =
  "bg-card border-line text-ink block min-h-11 w-full rounded-md border px-3 text-[15px] placeholder:text-mut aria-invalid:border-badtx disabled:bg-soft disabled:text-mut";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(inputClass, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      rows={3}
      className={cn(inputClass, "resize-y py-2.5", className)}
      {...props}
    />
  );
}

/** A plain drop-down list, as tall as an input. */
export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(inputClass, "pr-8", className)} {...props} />;
}

/**
 * A label above its control, from dp-core.mjs ".lb", with the hint and the
 * error tied to the control for screen readers.
 */
export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: (props: {
    id: string;
    "aria-invalid": boolean | undefined;
    "aria-describedby": string | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy =
    [hint ? hintId : "", error ? errorId : ""].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <label htmlFor={id} className="text-[13px] font-bold">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
      })}
      {hint ? (
        <p id={hintId} className="text-mut text-[13px]">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-badtx text-[13px] font-semibold">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** A tick box with its label beside it, in a 44 px row. */
export function Check({
  label,
  className,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { label: ReactNode }) {
  return (
    <label
      className={cn(
        "inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] has-disabled:cursor-not-allowed has-disabled:opacity-60",
        className,
      )}
    >
      <input type="checkbox" className="accent-ink size-[18px]" {...props} />
      {label}
    </label>
  );
}

import { cn } from "cn";
import type { ComponentProps } from "react";

// From dp-core.mjs ".btn": 44 px tall, 6 px corners, bold 15 px.
const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-transparent px-4 text-[15px] leading-[1.2] font-bold whitespace-nowrap no-underline cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60";

const variants = {
  /** The one main action on a screen. */
  primary: "bg-acc text-ink hover:opacity-90",
  /** Submit a form. */
  dark: "bg-ink text-paper hover:opacity-90",
  outline: "bg-card border-line text-ink hover:bg-soft",
  ghost: "bg-transparent text-ink hover:bg-soft",
  /** Suspend, archive, remove. */
  danger: "bg-card border-badline text-badtx hover:bg-badbg",
} as const;

export type ButtonVariant = keyof typeof variants;

export function buttonClass(
  variant: ButtonVariant = "outline",
  small = false,
  className?: string,
) {
  return cn(base, variants[variant], small && "px-3 text-sm", className);
}

/** The turning ring shown while a button's action runs. */
function Busy() {
  return (
    <span
      aria-hidden="true"
      className="size-4 flex-none animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
    />
  );
}

type Props = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  /** The card-header size: same height, tighter text. */
  small?: boolean;
  /**
   * The action is running. The button stays in place and keeps focus, but a
   * second press does nothing.
   */
  busy?: boolean;
};

export function Button({
  variant,
  small,
  busy = false,
  className,
  type = "button",
  children,
  onClick,
  ...props
}: Props) {
  return (
    <button
      type={busy ? "button" : type}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      className={buttonClass(variant, small, className)}
      onClick={busy ? undefined : onClick}
      {...props}
    >
      {busy ? <Busy /> : null}
      {children}
    </button>
  );
}

/** A square button that holds only an icon, from dp-core.mjs ".ib". */
export function IconButton({
  label,
  className,
  type = "button",
  ...props
}: Omit<ComponentProps<"button">, "aria-label"> & {
  /** What the button does, for people who cannot see the icon. */
  label: string;
}) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        "bg-card border-line text-ink hover:bg-soft inline-flex size-11 flex-none cursor-pointer items-center justify-center rounded-md border p-0 disabled:cursor-not-allowed disabled:opacity-60 [&_svg]:size-5",
        className,
      )}
      {...props}
    />
  );
}

/** An underlined text action, from dp-core.mjs ".lk". Still 44 px tall. */
export const linkClass =
  "inline-flex min-h-11 items-center border-0 bg-transparent p-0 text-sm font-bold whitespace-nowrap text-inherit underline underline-offset-[3px] cursor-pointer hover:decoration-2 disabled:cursor-not-allowed disabled:opacity-60";

export function LinkButton({
  className,
  type = "button",
  ...props
}: ComponentProps<"button">) {
  return <button type={type} className={cn(linkClass, className)} {...props} />;
}

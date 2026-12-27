import { platformWordmark } from "@/lib/platform";

/** The mark: an order ticket with its two notches. From dp-core.mjs `mark`. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 28 28"
      width={size}
      height={size}
      aria-hidden="true"
      className="block flex-none"
    >
      <path
        d="M4 3h20v8a3 3 0 0 0 0 6v8H4v-8a3 3 0 0 0 0-6V3Z"
        fill="var(--acc)"
      />
      <path
        d="M10 10h8M10 14h8M10 18h5"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        stroke="var(--ink)"
      />
    </svg>
  );
}

export function Logo({ size = 19 }: { size?: number }) {
  return (
    <span
      className="font-heading inline-flex items-center gap-2 leading-[1.08] font-extrabold tracking-[-0.03em]"
      style={{ fontSize: size }}
    >
      <Mark size={size + 3} />
      {platformWordmark}
    </span>
  );
}

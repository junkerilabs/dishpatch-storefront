import type { ReactNode } from "react";

/** A screen's title row: the heading, one line under it, actions on the right. */
export function PageHeader({
  title,
  sub,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  /** Actions on the right. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
      <div className="min-w-0">
        <h1 className="font-heading text-[clamp(24px,2.6vw,28px)] leading-[1.08] font-extrabold tracking-[-0.025em]">
          {title}
        </h1>
        {sub ? <p className="text-mut mt-1">{sub}</p> : null}
      </div>
      {children ? (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      ) : null}
    </div>
  );
}

/** The page's main area: one column with the board's gaps. */
export function PageMain({ children }: { children: ReactNode }) {
  return (
    <main
      id="main"
      className="grid grid-cols-[minmax(0,1fr)] content-start gap-[clamp(14px,1.8vw,20px)] p-[clamp(16px,2.4vw,28px)]"
    >
      {children}
    </main>
  );
}

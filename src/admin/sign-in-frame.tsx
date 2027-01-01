import type { ReactNode } from "react";
import { Card } from "@/components/admin/card";
import { Logo } from "@/components/admin/logo";

/** The page around sign-in: the platform's name, one card, a way back to the site. */
export function SignInFrame({
  restaurant,
  children,
}: {
  /** Whose site the way back leads to. Without it there is no way back. */
  restaurant?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr_auto]">
      <header className="px-6 py-5">
        <Logo size={22} />
      </header>
      <main id="main" className="grid place-items-center px-4 py-6">
        <Card className="grid w-full max-w-[400px] gap-4 p-5 sm:p-7">
          {children}
        </Card>
      </main>
      {restaurant ? (
        <footer className="text-ink2 px-6 py-5 text-center text-sm">
          Here to order food?{" "}
          <a
            href="/"
            className="inline-flex min-h-11 items-center font-bold text-inherit underline underline-offset-[3px]"
          >
            Go to {restaurant}’s site
          </a>
        </footer>
      ) : null}
    </div>
  );
}

/** The small words above a sign-in card's title. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-mut text-xs font-bold tracking-[0.1em] uppercase">
      {children}
    </p>
  );
}

export function CardTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="font-heading -mt-2 text-2xl leading-[1.08] font-extrabold tracking-[-0.025em] sm:text-[28px]">
      {children}
    </h1>
  );
}

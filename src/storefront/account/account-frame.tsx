"use client";

import { LogOut, ReceiptText, Star, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { signOut, useSession } from "@/api/session";
import { useCustomer } from "@/storefront/customer";
import { input } from "@/storefront/fields";
import { pages } from "@/storefront/site/pages";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");

export const accountCard =
  "grid gap-4 rounded-panel border border-line bg-card p-[clamp(18px,2.2cqi,26px)]";
export const accountInput = input;
export const accountLabel = "grid gap-1.5 font-bold text-[14px]";
export const accountPrimary =
  "sf-btn cursor-pointer justify-center border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60";
export const accountQuiet =
  "cursor-pointer border-0 bg-transparent p-0 font-bold text-[15px] text-ink underline disabled:opacity-60";

/**
 * The account pages' frame: who is signed in, the pages of the account, and
 * signing out. Someone who is not signed in is sent to sign in, and comes
 * back here afterwards. Someone who works here has no orders or rewards of
 * their own, so they get their profile and nothing else.
 */
export function AccountFrame({
  title,
  columns = true,
  rewards = false,
  children,
}: {
  title: string;
  /** The restaurant runs a rewards program here. */
  rewards?: boolean;
  /** Cards side by side where there is room, or one under the other. */
  columns?: boolean;
  children: ReactNode;
}) {
  const session = useSession();
  const customer = useCustomer() !== undefined;
  const router = useRouter();
  const pathname = usePathname();
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const signedOut = session.status === "signedOut";
  useEffect(() => {
    if (signedOut && !leaving)
      router.replace(
        `${pages.signIn ?? "/"}?next=${encodeURIComponent(pathname)}`,
      );
  }, [signedOut, leaving, router, pathname]);
  const away =
    session.status === "signedIn" && !customer && pathname !== pages.account;
  useEffect(() => {
    if (away) router.replace(pages.account ?? pages.home);
  }, [away, router]);
  if (session.status !== "signedIn" || away)
    return (
      <p className="m-0 text-quiet" aria-busy>
        Opening your account…
      </p>
    );

  const { profile } = session;
  const links = [
    ...(customer && pages.orders
      ? [{ href: pages.orders, label: "Orders", Icon: ReceiptText }]
      : []),
    ...(pages.account
      ? [{ href: pages.account, label: "Profile", Icon: UserRound }]
      : []),
    ...(customer && rewards && pages.rewards
      ? [{ href: pages.rewards, label: "Rewards", Icon: Star }]
      : []),
  ];

  // On a phone the board folds the column into a row of pills above the
  // page. It is the same landmark and the same links at both sizes.
  const pill =
    "phone:min-h-11 phone:shrink-0 phone:whitespace-nowrap phone:rounded-full phone:border phone:border-line phone:px-4";
  return (
    <div className="flex phone:flex-col items-start gap-[clamp(24px,3.6cqi,48px)] phone:gap-5">
      <aside
        aria-label="Your account"
        className="desk:sticky desk:top-4 phone:-mx-5 flex desk:block phone:w-[calc(100%+40px)] desk:flex-[0_0_264px] phone:gap-2 phone:scroll-px-10 phone:overflow-x-auto desk:rounded-panel desk:border desk:border-line desk:bg-card desk:p-5 phone:px-5 phone:py-0.5 [scrollbar-width:none]"
      >
        <div className="flex phone:hidden items-center gap-3">
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand font-bold text-on-brand"
          >
            {initials(profile.name ?? "")}
          </span>
          <span className="min-w-0 font-bold [overflow-wrap:anywhere]">
            {profile.name}
          </span>
        </div>
        <nav
          aria-label="Account pages"
          className="desk:mt-4 desk:grid flex desk:gap-1 phone:gap-2"
        >
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={pathname === link.href ? "page" : undefined}
              className={`flex desk:min-h-[46px] items-center gap-3 desk:rounded-[calc(var(--sf-r)*0.4)] desk:px-3 font-semibold no-underline aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-page ${pill}`}
            >
              <link.Icon aria-hidden className="size-5 phone:hidden" />
              {link.label}
            </Link>
          ))}
        </nav>
        {failed && (
          <p
            role="alert"
            className="m-0 desk:mt-3 font-semibold text-[14px] phone:self-center phone:whitespace-nowrap"
          >
            You could not be signed out just now. Please try again.
          </p>
        )}
        <button
          type="button"
          disabled={leaving}
          className={`desk:mt-3 flex desk:min-h-[46px] desk:w-full cursor-pointer items-center gap-3 border-0 desk:border-line desk:border-t bg-transparent desk:px-3 desk:pt-3 text-left font-semibold text-[17px] text-quiet disabled:opacity-60 ${pill}`}
          onClick={async () => {
            setLeaving(true);
            setFailed(false);
            try {
              await signOut();
              router.replace(pages.home);
            } catch {
              setFailed(true);
              setLeaving(false);
            }
          }}
        >
          <LogOut aria-hidden className="size-5 phone:hidden" />
          {leaving ? "Signing out…" : "Sign out"}
        </button>
      </aside>
      <div className="min-w-0 flex-1 phone:w-full">
        <h1 className="sf-h m-0 text-(length:--sf-h2)">{title}</h1>
        <div
          className={`mt-6 grid items-start gap-4 ${columns ? "grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))]" : ""}`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

export function Said({
  id,
  ok,
  text,
}: {
  id?: string;
  ok?: boolean;
  text: string | undefined;
}) {
  if (!text) return null;
  return (
    <p
      id={id}
      role={ok ? "status" : "alert"}
      className={`m-0 font-semibold text-[14px] ${ok ? "" : "text-destructive"}`}
    >
      {text}
    </p>
  );
}

export const accountHeading = "m-0 font-bold text-[20px]";
export const accountLink =
  "min-h-[44px] cursor-pointer border-0 bg-transparent p-0 font-bold text-[15px] text-ink underline";

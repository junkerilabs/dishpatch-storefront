"use client";

import { LogOut, ReceiptText, Star, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { signOut, useSession } from "@/api/session";
import { pages } from "@/storefront/site/pages";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");

export const accountCard =
  "grid gap-4 rounded-panel border border-line bg-card p-[clamp(18px,3cqi,28px)]";
export const accountInput =
  "min-h-[50px] w-full rounded-button border border-line bg-page px-3.5 text-[16px] text-ink aria-[invalid=true]:border-destructive";
export const accountLabel = "grid gap-1.5 font-bold text-[14px]";
export const accountPrimary =
  "sf-btn cursor-pointer justify-center border-0 bg-brand text-on-brand disabled:cursor-not-allowed disabled:opacity-60";
export const accountQuiet =
  "cursor-pointer border-0 bg-transparent p-0 font-bold text-[15px] text-ink underline disabled:opacity-60";

/**
 * The account pages' frame: who is signed in, the pages of the account, and
 * signing out. Someone who is not signed in is sent to sign in, and comes
 * back here afterwards.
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
  if (session.status !== "signedIn")
    return (
      <p className="m-0 text-quiet" aria-busy>
        Opening your account…
      </p>
    );

  const { profile } = session;
  const links = [
    ...(pages.orders
      ? [{ href: pages.orders, label: "Orders", Icon: ReceiptText }]
      : []),
    ...(pages.account
      ? [{ href: pages.account, label: "Profile", Icon: UserRound }]
      : []),
    ...(rewards && pages.rewards
      ? [{ href: pages.rewards, label: "Rewards", Icon: Star }]
      : []),
  ];

  return (
    <div className="flex flex-wrap items-start gap-[clamp(20px,3cqi,36px)]">
      <aside
        aria-label="Your account"
        className={`${accountCard} flex-[1_1_220px] md:max-w-[280px]`}
      >
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand font-bold text-on-brand"
          >
            {initials(profile.name ?? "")}
          </span>
          <span className="min-w-0 font-bold text-[18px] [overflow-wrap:anywhere]">
            {profile.name}
          </span>
        </div>
        <nav aria-label="Account pages" className="grid gap-1">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={pathname === link.href ? "page" : undefined}
              className="flex min-h-[44px] items-center gap-3 rounded-button px-3 font-semibold no-underline aria-[current=page]:bg-ink aria-[current=page]:text-page"
            >
              <link.Icon aria-hidden className="size-[18px]" />
              {link.label}
            </Link>
          ))}
        </nav>
        {failed && (
          <p role="alert" className="m-0 font-semibold text-[14px]">
            You could not be signed out just now. Please try again.
          </p>
        )}
        <button
          type="button"
          disabled={leaving}
          className="flex min-h-[44px] cursor-pointer items-center gap-3 border-0 border-line border-t bg-transparent px-3 pt-2 text-left font-semibold text-[16px] text-ink disabled:opacity-60"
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
          <LogOut aria-hidden className="size-[18px]" />
          {leaving ? "Signing out…" : "Sign out"}
        </button>
      </aside>
      <div className="grid min-w-0 flex-[3_1_420px] gap-5">
        <h1 className="sf-h m-0 text-(length:--sf-h2)">{title}</h1>
        <div
          className={`grid items-start gap-5 ${columns ? "grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))]" : ""}`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

export function Said({ ok, text }: { ok?: boolean; text: string | undefined }) {
  if (!text) return null;
  return (
    <p
      role={ok ? "status" : "alert"}
      className={`m-0 font-semibold text-[14px] ${ok ? "" : "text-destructive"}`}
    >
      {text}
    </p>
  );
}

export const accountHeading = "m-0 font-bold text-[18px]";
export const accountLink =
  "min-h-[44px] cursor-pointer border-0 bg-transparent p-0 font-bold text-[15px] text-ink underline";

"use client";

import { useState } from "react";
import { useSession } from "@/api/session";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { NavLink } from "@/storefront/site/pages";
import { useCartCount } from "@/storefront/site/use-cart-count";
import { Icon } from "../icons";

export type ActionsProps = {
  links: NavLink[];
  name: string;
  /** Addresses of the pages that exist. A missing one hides its control. */
  menuHref: string;
  cartHref?: string;
  signInHref?: string;
  accountHref?: string;
  /** "Open now · until 10 pm", shown in the phone menu. */
  openText?: string;
  /** Minimal header: the menu button shows on desktop too. */
  menuAlways?: boolean;
  /** The floating bar holds its own buttons tighter. */
  noOrderButton?: boolean;
  /** Nobody can order: the Order button names the menu it leads to. */
  ordersOff?: boolean;
};

const orderWords = (off: boolean | undefined) =>
  off ? "View the menu" : "Order online";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");

const outline =
  "border border-[color:var(--nl,var(--sf-line))] inline-flex items-center justify-center";

function AccountChip({
  href,
  children,
}: {
  href: string | undefined;
  children: React.ReactNode;
}) {
  const className = `${outline} tight:hidden min-h-[46px] gap-2 rounded-full py-0 pr-3.5 pl-1.5 font-semibold text-[15px] no-underline`;
  return href ? (
    <a href={href} data-signed-in className={className}>
      <span className="sr-only">Your account: </span>
      {children}
    </a>
  ) : (
    <span data-signed-in className={className}>
      <span className="sr-only">Signed in as </span>
      {children}
    </span>
  );
}

/**
 * The right-hand side of every header: the account, the cart with its count,
 * the Order button on desktop, and the menu button on a phone.
 */
export function HeaderActions(props: ActionsProps) {
  const session = useSession();
  const count = useCartCount();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const firstName = profile?.name?.split(/\s+/)[0];

  return (
    <div className="flex items-center gap-2">
      {profile ? (
        // A link once the account page exists; until then, who is signed in.
        <AccountChip href={props.accountHref}>
          <span
            aria-hidden="true"
            className="flex size-[34px] items-center justify-center rounded-full bg-brand font-bold text-[13px] text-on-brand"
          >
            {initials(profile.name ?? "")}
          </span>
          {firstName}
        </AccountChip>
      ) : (
        props.signInHref && (
          <a
            href={props.signInHref}
            className="tight:hidden inline-flex min-h-[46px] items-center gap-2 whitespace-nowrap px-3 font-semibold text-[15px] no-underline"
          >
            <Icon name="user" size={20} />
            Sign in
          </a>
        )
      )}
      {props.cartHref && (
        <a
          href={props.cartHref}
          aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}
          className={`${outline} relative size-[46px] rounded-button`}
        >
          <Icon name="bag" />
          {count > 0 && (
            <span
              aria-hidden="true"
              className="-top-1.5 -right-1.5 absolute flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-[5px] font-bold text-[12px] text-on-brand"
            >
              {count}
            </span>
          )}
        </a>
      )}
      {!props.noOrderButton && (
        <a
          href={props.menuHref}
          className="sf-btn sf-btn-p tight:hidden min-h-[46px]"
        >
          {orderWords(props.ordersOff)}
        </a>
      )}
      <PhoneMenu {...props} signedInAs={profile ? firstName : undefined} />
    </div>
  );
}

/**
 * The navigation as a sheet. Base UI keeps focus inside it while it is open,
 * closes it on Escape and puts focus back on the button.
 */
function PhoneMenu({
  links,
  name,
  menuHref,
  signInHref,
  accountHref,
  openText,
  menuAlways,
  ordersOff,
  signedInAs,
}: ActionsProps & { signedInAs?: string }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const link =
    "flex min-h-12 items-center border-line border-b font-semibold text-[18px] no-underline";

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label="Open navigation"
        className={`${outline} ${menuAlways ? "" : "roomy:hidden"} size-[46px] cursor-pointer rounded-button bg-transparent text-inherit`}
      >
        <Icon name="menu" />
      </SheetTrigger>
      <SheetContent side="right" className="gap-0 text-[17px]">
        <SheetHeader>
          <SheetTitle className="sf-h font-[weight:var(--sf-display-weight)] text-[22px]">
            {name}
          </SheetTitle>
          <SheetDescription className={openText ? "text-[15px]" : "sr-only"}>
            {openText ?? "Navigation"}
          </SheetDescription>
        </SheetHeader>
        <nav aria-label="Main" className="flex flex-col px-4">
          {links.map(({ label, href }) => (
            <a key={href} href={href} onClick={close} className={link}>
              {label}
            </a>
          ))}
          {signedInAs && accountHref ? (
            <a href={accountHref} onClick={close} className={link}>
              Your account
            </a>
          ) : (
            signInHref && (
              <a href={signInHref} onClick={close} className={link}>
                Sign in
              </a>
            )
          )}
        </nav>
        <div className="mt-auto p-4">
          <a
            href={menuHref}
            onClick={close}
            className="sf-btn sf-btn-p w-full justify-center"
          >
            {orderWords(ordersOff)}
          </a>
        </div>
      </SheetContent>
    </Sheet>
  );
}

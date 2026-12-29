"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  openOperatorAccess,
  operatorEntryPath,
  useOperatorAccess,
  wasOperatorWindow,
} from "@/api/operator-access";
import {
  profileChanged,
  restoreSession,
  signOut,
  useSession,
} from "@/api/session";
import { Button, buttonClass, LinkButton } from "@/components/admin/button";
import { Notice } from "@/components/admin/notice";
import { canOpenAdmin } from "./access";
import { AdminShell } from "./admin-shell";
import type { AdminSite } from "./get-restaurant";
import { OperatorWindow } from "./operator/operator-window";
import { CodeAppSetup } from "./settings/code-app";
import { SignIn } from "./sign-in";
import { CardTitle, Eyebrow, SignInFrame } from "./sign-in-frame";

/** The one screen without the sidebar: the kitchen's tablet (DS-76). */
export const kitchenPath = "/admin/orders/kitchen";

/**
 * Everything behind sign-in. Nothing of a screen renders, and none of its
 * requests are sent, until the person is known to be the restaurant's staff.
 * Sign-in happens in place, so afterwards they are on the page they asked for.
 *
 * A window is either the staff's or an operator's (DS-106), decided once
 * when its page loads and never changed after: the console's entry page, and
 * a reload of a window that was an operator's, take the console's code and
 * leave the staff session alone. Every other window restores the staff
 * session and takes no code.
 */
export function AdminGate({
  site,
  children,
}: {
  site: AdminSite;
  children: ReactNode;
}) {
  const session = useSession();
  const operator = useOperatorAccess();
  const pathname = usePathname();
  // Holds the recovery codes on the page until they are put away, also when a
  // renewal says meanwhile that the code app is on.
  const [codesShown, setCodesShown] = useState(false);
  // Whoever signs in next is not shown a page held for the last person.
  if (codesShown && session.status === "signedOut") setCodesShown(false);
  const decided = useRef(false);
  useEffect(() => {
    if (decided.current) return;
    decided.current = true;
    if (pathname === operatorEntryPath || wasOperatorWindow())
      openOperatorAccess(site.consoleOrigin);
    else void restoreSession();
  }, [pathname, site.consoleOrigin]);

  if (operator.status !== "none")
    return (
      <OperatorWindow
        restaurant={site.restaurant}
        access={operator}
        bare={pathname === kitchenPath}
      >
        {children}
      </OperatorWindow>
    );

  if (session.status === "loading")
    return (
      <main id="main" className="p-[clamp(16px,2.4vw,28px)]">
        <p role="status" className="text-mut">
          Checking your session…
        </p>
      </main>
    );
  if (session.status === "signedOut")
    return (
      <SignInFrame restaurant={site.restaurant}>
        <SignIn
          restaurant={site.restaurant}
          turnstileSiteKey={site.turnstileSiteKey}
          ended={session.ended}
        />
      </SignInFrame>
    );
  if (!canOpenAdmin(session.profile))
    return (
      <SignInFrame restaurant={site.restaurant}>
        <StaffOnly
          restaurant={site.restaurant}
          email={session.profile.email ?? "This account"}
        />
      </SignInFrame>
    );
  if (session.codeAppNeeded || codesShown)
    return (
      <SignInFrame restaurant={site.restaurant}>
        <CodeAppNeeded
          restaurant={site.restaurant}
          onCodes={() => setCodesShown(true)}
          onDone={() => {
            // The session no longer needs one: the screens open.
            profileChanged(session.profile);
            setCodesShown(false);
          }}
        />
      </SignInFrame>
    );
  // The kitchen's tablet shows the orders and nothing around them.
  if (pathname === kitchenPath) return children;
  return (
    <AdminShell restaurant={site.restaurant} profile={session.profile}>
      {children}
    </AdminShell>
  );
}

function useSignOut() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function leave() {
    setBusy(true);
    setFailed(false);
    try {
      await signOut();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return { busy, failed, leave };
}

const SignOutFailed = () => (
  <Notice>
    <p className="font-semibold">
      Could not sign out. You are still signed in. Try again.
    </p>
  </Notice>
);

/**
 * The restaurant asks everyone for a sign-in code, and this person has no
 * code app yet. The backend opens nothing else to them until they do.
 */
function CodeAppNeeded({
  restaurant,
  onCodes,
  onDone,
}: {
  restaurant: string;
  onCodes: () => void;
  onDone: () => void;
}) {
  const { busy, failed, leave } = useSignOut();
  const [codes, setCodes] = useState(false);
  return (
    <>
      <Eyebrow>Restaurant admin</Eyebrow>
      <CardTitle>
        {codes ? "Your recovery codes" : "Set up your code app"}
      </CardTitle>
      {codes ? null : (
        <p>
          {restaurant} asks everyone who works here for a code when they sign
          in. Set yours up to carry on.
        </p>
      )}
      <CodeAppSetup
        onCodes={() => {
          setCodes(true);
          onCodes();
        }}
        onDone={onDone}
      />
      {failed ? <SignOutFailed /> : null}
      {codes ? null : (
        <LinkButton
          className="-my-2.5 justify-self-start"
          disabled={busy}
          onClick={() => void leave()}
        >
          Sign out
        </LinkButton>
      )}
    </>
  );
}

/** A guest's account signed in. It gets no further than this card. */
function StaffOnly({
  restaurant,
  email,
}: {
  restaurant: string;
  email: string;
}) {
  const { busy, failed, leave } = useSignOut();
  return (
    <>
      <Eyebrow>Restaurant admin</Eyebrow>
      <CardTitle>This page is for restaurant staff</CardTitle>
      <p>
        {email} is a guest account. It can order from {restaurant}, but it
        cannot open the admin.
      </p>
      {failed ? <SignOutFailed /> : null}
      <a href="/" className={buttonClass("dark")}>
        Go to {restaurant}’s site
      </a>
      <Button busy={busy} onClick={() => void leave()}>
        Sign in with a staff account
      </Button>
    </>
  );
}

"use client";

import { usePathname, useRouter } from "next/navigation";
import { type CSSProperties, type ReactNode, useEffect } from "react";
import {
  type OperatorAccess,
  operatorEntryPath,
  type Refusal,
} from "@/api/operator-access";
import { useSession } from "@/api/session";
import { Notice } from "@/components/admin/notice";
import { AdminShell } from "../admin-shell";
import { closedToOperator, homeFor, operatorMayUseAdmin } from "../permissions";
import { CardTitle, Eyebrow, SignInFrame } from "../sign-in-frame";
import { OperatorBar, operatorBarHeight } from "./operator-bar";
import { OperatorQuestionDialog } from "./operator-question";

const again = "Open this restaurant again from the console.";
const refusals: Record<Refusal, { title: string; text: string }> = {
  notSetUp: {
    title: "Operator access isn’t set up",
    text: "Operators can’t open this site’s admin.",
  },
  notOpened: {
    title: "Open from the console",
    text: "Operators open a restaurant’s admin from the console.",
  },
  noCode: {
    title: "No response from the console",
    text: again,
  },
  codeRefused: {
    title: "Code expired",
    text: `Each code works once, for 1 minute. ${again}`,
  },
  tooMany: {
    title: "Too many attempts",
    text: `Wait a few minutes. ${again}`,
  },
  failed: {
    title: "Couldn’t open the admin",
    text: again,
  },
};

/**
 * An operator's window, in place of the staff sign-in and its shell
 * (DS-106). It shows the admin only while the operator's session is live.
 * Before and after, it shows one card that says what happened. It never
 * shows the staff sign-in: when the session is over the screens are gone and
 * the way back in is the console.
 */
export function OperatorWindow({
  restaurant,
  access,
  bare,
  children,
}: {
  restaurant: string;
  /** The kitchen's tablet: the bar and the orders, with no sidebar. */
  bare: boolean;
  access: Exclude<OperatorAccess, { status: "none" }>;
  children: ReactNode;
}) {
  const session = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const profile =
    access.status === "active" && session.status === "signedIn"
      ? session.profile
      : undefined;
  const usable = access.status === "active" && operatorMayUseAdmin(access.role);
  // The console opens the entry page. The admin starts on its first screen.
  const arriving = usable && pathname === operatorEntryPath;
  const home = homeFor(profile);
  useEffect(() => {
    if (arriving && profile) router.replace(home);
  }, [arriving, profile, home, router]);

  if (access.status === "opening")
    return (
      <Card restaurant={restaurant} title="Opening the admin…">
        <p role="status">Waiting for the console.</p>
      </Card>
    );
  if (access.status === "refused") {
    const { title, text } = refusals[access.why];
    return (
      <Card restaurant={restaurant} title={title}>
        <p role="alert">{text}</p>
      </Card>
    );
  }
  if (access.status === "ended")
    return (
      <Card
        restaurant={restaurant}
        title={
          access.left ? `You left ${restaurant}` : "Operator session ended"
        }
      >
        <p role="status">
          {access.left
            ? "Your session ended here and in the console. You can close this window."
            : `Sessions last up to 1 hour. ${again}`}
        </p>
      </Card>
    );

  return (
    <div style={{ "--operator-bar": operatorBarHeight } as CSSProperties}>
      <OperatorBar access={access} />
      {!usable ? (
        <main id="main" className="p-[clamp(16px,2.4vw,28px)]">
          <Notice title="Your operator role can’t open the admin" quiet>
            <p>Use the console for this restaurant.</p>
          </Notice>
        </main>
      ) : !profile || arriving ? null : bare &&
        !closedToOperator(profile, pathname) ? (
        children
      ) : (
        <AdminShell restaurant={restaurant} profile={profile}>
          {children}
        </AdminShell>
      )}
      <OperatorQuestionDialog />
    </div>
  );
}

/** One card on the sign-in page's frame, without the sign-in. */
function Card({
  restaurant,
  title,
  children,
}: {
  restaurant: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <SignInFrame restaurant={restaurant}>
      <Eyebrow>Operator access</Eyebrow>
      <CardTitle>{title}</CardTitle>
      {children}
    </SignInFrame>
  );
}

"use client";

import { cn } from "cn";
import {
  ActivityIcon,
  ChartColumnIcon,
  ChevronsUpDownIcon,
  CreditCardIcon,
  ExternalLinkIcon,
  GiftIcon,
  GlobeIcon,
  HouseIcon,
  KeyRoundIcon,
  type LucideIcon,
  MenuIcon,
  ReceiptTextIcon,
  SettingsIcon,
  StarIcon,
  TagIcon,
  UsersIcon,
  UtensilsIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import type { LocationSummary, ProfileResponse } from "@/api/generated/model";
import { signOut } from "@/api/session";
import { buttonClass, IconButton, linkClass } from "@/components/admin/button";
import { Mark } from "@/components/admin/logo";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { platformName, platformWordmark } from "@/lib/platform";
import {
  adminHref,
  type Chosen,
  openLine,
  openLineForAll,
  useChosenLocation,
  useMyLocations,
} from "./locations";
import {
  atLeast,
  closedToOperator,
  homeFor,
  operatorOf,
  printersOnly,
  roleNames,
  roleOf,
  type Section,
  type SectionId,
  sectionAt,
  sectionsFor,
} from "./permissions";

const icons: Record<SectionId, LucideIcon> = {
  dashboard: HouseIcon,
  orders: ReceiptTextIcon,
  menu: UtensilsIcon,
  customers: UsersIcon,
  promos: TagIcon,
  "gift-cards": GiftIcon,
  reviews: StarIcon,
  reports: ChartColumnIcon,
  payments: CreditCardIcon,
  website: GlobeIcon,
  settings: SettingsIcon,
  activity: ActivityIcon,
  account: KeyRoundIcon,
};

export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    words.length > 1
      ? `${words[0][0]}${words[words.length - 1][0]}`
      : (words[0]?.slice(0, 2) ?? "");
  return letters.toUpperCase();
}

const allValue = "all";

/** The restaurant and the location in view. Pressing it lists the others. */
function LocationSwitcher({
  restaurant,
  locations,
  chosen,
  allowsAll,
  onChoose,
}: {
  restaurant: string;
  locations: readonly LocationSummary[];
  chosen: Chosen;
  allowsAll: boolean;
  onChoose: (locationId: string | undefined) => void;
}) {
  const line = chosen.all
    ? "All locations"
    : (chosen.location?.name ?? "No location");
  const face = (
    <>
      <span
        aria-hidden="true"
        className="bg-accd flex size-9 flex-none items-center justify-center rounded-md text-sm font-bold text-white"
      >
        {initials(restaurant)}
      </span>
      <span className="min-w-0 flex-1">
        <b className="block truncate leading-[1.2]">{restaurant}</b>
        <span className="text-bar-mut block truncate text-[13px]">{line}</span>
      </span>
    </>
  );
  const box =
    "text-paper flex min-h-14 w-full flex-none items-center gap-2.5 rounded-lg border border-white/[0.18] bg-white/[0.08] px-2.5 py-2 text-left";
  // One location and nothing else to pick: a plain line, not a control.
  if (locations.length < 2) return <div className={box}>{face}</div>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(box, "cursor-pointer hover:bg-white/[0.14]")}
      >
        {face}
        <span className="sr-only">. Switch location</span>
        <ChevronsUpDownIcon aria-hidden="true" className="size-[18px]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        <DropdownMenuRadioGroup
          value={chosen.all ? allValue : (chosen.location?.id ?? "")}
          onValueChange={(value) =>
            onChoose(value === allValue ? undefined : String(value))
          }
        >
          {allowsAll ? (
            <DropdownMenuRadioItem
              value={allValue}
              closeOnClick
              className="min-h-11"
            >
              All locations
            </DropdownMenuRadioItem>
          ) : null}
          {locations.map((location) => (
            <DropdownMenuRadioItem
              key={location.id}
              value={location.id ?? ""}
              closeOnClick
              className="min-h-11"
            >
              {location.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const groups = ["Today", "Menu", "Guests", "Business", "Setup"] as const;

/** The sections this person sees, grouped as on the board. */
function Sections({
  mine,
  current,
  locationId,
  onGo,
}: {
  mine: readonly Section[];
  current: Section | undefined;
  locationId: string | undefined;
  onGo?: () => void;
}) {
  return (
    <nav
      aria-label="Sections"
      // The sections scroll between the switcher and the person, which stay put.
      className="-mx-1 grid min-h-0 flex-1 content-start gap-3.5 overflow-y-auto px-1"
    >
      {groups.map((group) => {
        const items = mine.filter((section) => section.group === group);
        if (items.length === 0) return null;
        return (
          <div key={group}>
            <p className="px-3 pb-1 text-xs font-bold tracking-[0.1em] text-[#A79E90] uppercase">
              {group}
            </p>
            {items.map((section) => {
              const Icon = icons[section.id];
              const here = current?.id === section.id;
              return (
                <Link
                  key={section.id}
                  href={adminHref(section.path, locationId)}
                  aria-current={here ? "page" : undefined}
                  onClick={onGo}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-md px-3 font-semibold no-underline",
                    here
                      ? "bg-paper text-ink"
                      : "text-bar-text hover:bg-white/[0.08] hover:text-white",
                  )}
                >
                  <Icon aria-hidden="true" className="size-5 flex-none" />
                  {section.label}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

/** Who is signed in, with their role and the way out. */
function Person({
  profile,
  onProblem,
}: {
  profile: ProfileResponse;
  onProblem: (failed: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const name = profile.name || profile.email || "Signed in";
  const role = roleOf(profile);
  // An operator leaves from the bar above every screen, not from here.
  const operator = operatorOf(profile) !== undefined;
  async function leave() {
    setBusy(true);
    onProblem(false);
    try {
      await signOut();
    } catch {
      onProblem(true);
      setBusy(false);
    }
  }
  return (
    <div className="flex min-h-[52px] items-center gap-3 px-3">
      <span
        aria-hidden="true"
        className="bg-hl text-ink flex size-[34px] flex-none items-center justify-center rounded-full text-[13px] font-bold"
      >
        {initials(name)}
      </span>
      <span className="min-w-0 flex-1">
        <b className="text-paper block truncate leading-[1.2]">{name}</b>
        <span className="text-bar-mut text-[13px]">
          {operator ? "Operator" : role ? roleNames[role] : ""}
        </span>
      </span>
      {operator ? null : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void leave()}
          className="text-bar-text inline-flex min-h-11 cursor-pointer items-center border-0 bg-transparent px-1 text-sm font-semibold underline underline-offset-[3px] hover:text-white disabled:opacity-60"
        >
          Sign out
        </button>
      )}
    </div>
  );
}

/**
 * The frame around every admin screen: the sidebar on a wide screen, a top
 * bar and a tab bar on a phone. Each person sees the restaurant, the
 * locations and the sections that are theirs.
 */
export function AdminShell({
  restaurant,
  profile,
  children,
}: {
  restaurant: string;
  profile: ProfileResponse;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [navOpen, setNavOpen] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);

  const mine = sectionsFor(profile);
  const current = sectionAt(pathname);
  const closed = closedToOperator(profile, pathname);
  const allowed = !closed && (current ? atLeast(profile, current.needs) : true);
  const { locations, loading, error, retry } = useMyLocations(profile);
  const chosen = useChosenLocation(locations);
  // What the links carry on: only a location the person picked themselves.
  const asked = params.get("location");
  const kept = locations.some((location) => location.id === asked)
    ? (asked ?? undefined)
    : undefined;

  // The dashboard is the front door. Someone whose role has no dashboard is
  // taken to their own first screen instead of a refusal.
  const home = homeFor(profile);
  const misplaced = !allowed && current?.id === "dashboard";
  useEffect(() => {
    if (misplaced) router.replace(home);
  }, [misplaced, home, router]);

  function choose(locationId: string | undefined) {
    const next = new URLSearchParams(params);
    if (locationId) next.set("location", locationId);
    else next.delete("location");
    const query = next.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  // The list these operators may read has no opening hours in it.
  const onlyPrinters = printersOnly(profile);
  const status = loading
    ? "Checking opening hours…"
    : chosen.location
      ? openLine(chosen.location)
      : openLineForAll(locations);
  const statusLine = onlyPrinters ? null : (
    <div className="rounded-lg bg-white/[0.08] px-3 py-2">
      <b className="block leading-[1.2]">
        {chosen.all ? "All locations" : (chosen.location?.name ?? "Location")}
      </b>
      <span data-testid="open-line" className="text-bar-mut text-[13px]">
        {status}
      </span>
    </div>
  );
  const switcher = (
    <LocationSwitcher
      restaurant={restaurant}
      locations={locations}
      chosen={chosen}
      allowsAll={current?.allLocations ?? true}
      onChoose={(id) => {
        setNavOpen(false);
        choose(id);
      }}
    />
  );
  const person = <Person profile={profile} onProblem={setSignOutFailed} />;
  const tabs = mine.filter((section) => section.tab);

  return (
    // Below the operator's bar, when there is one (DS-106).
    <div className="flex min-h-[calc(100dvh-var(--operator-bar,0px))] items-stretch">
      <aside
        aria-label="Admin"
        className="bg-ink text-paper sticky top-[var(--operator-bar,0px)] hidden h-[calc(100dvh-var(--operator-bar,0px))] w-[248px] flex-none flex-col gap-[18px] px-3.5 py-[18px] md:flex"
      >
        <Link
          href={adminHref(mine[0]?.path ?? "", kept)}
          aria-label={`${platformName} admin home`}
          className="font-heading text-paper inline-flex items-center gap-2 px-1.5 text-[21px] leading-[1.08] font-extrabold tracking-[-0.03em] no-underline"
        >
          <Mark size={24} />
          {platformWordmark}
        </Link>
        {switcher}
        <Sections mine={mine} current={current} locationId={kept} />
        <div className="grid flex-none gap-2.5">
          {statusLine}
          {person}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-card border-line flex min-h-16 items-center gap-2.5 border-b px-[clamp(16px,2.4vw,28px)] py-2.5">
          <IconButton
            label="Open navigation"
            className="md:hidden"
            onClick={() => setNavOpen(true)}
          >
            <MenuIcon aria-hidden="true" />
          </IconButton>
          <span className="min-w-0 flex-1 md:hidden">
            <b className="block truncate leading-[1.2]">{restaurant}</b>
            <span className="text-mut block truncate text-[13px]">
              {chosen.all ? "All locations" : chosen.location?.name}
              {loading || onlyPrinters ? "" : ` · ${status}`}
            </span>
          </span>
          <span className="hidden flex-1 md:block" />
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className={buttonClass("ghost", false, "max-md:px-2")}
          >
            <ExternalLinkIcon aria-hidden="true" className="size-[18px]" />
            <span className="max-md:sr-only">View my site</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </header>

        <div className="flex-1">
          {signOutFailed || error ? (
            <div className="grid gap-2 px-[clamp(16px,2.4vw,28px)] pt-4">
              {signOutFailed ? (
                <Notice>
                  <p>Could not sign out. You are still signed in. Try again.</p>
                </Notice>
              ) : null}
              {error ? (
                <ProblemNotice
                  title="The locations could not be loaded"
                  error={error}
                  onRetry={retry}
                />
              ) : null}
            </div>
          ) : null}
          {allowed ? (
            children
          ) : misplaced ? null : (
            <main id="main" className="p-[clamp(16px,2.4vw,28px)]">
              <h1 className="sr-only">Restaurant admin</h1>
              {closed && onlyPrinters ? (
                <Notice
                  title="Your operator role opens only the printers"
                  quiet
                >
                  <p>
                    Everything else in this restaurant’s admin is closed to you.
                  </p>
                  <p className="mt-1">
                    <Link
                      href={adminHref("/settings", kept)}
                      className={linkClass}
                    >
                      Go to the printers
                    </Link>
                  </p>
                </Notice>
              ) : closed ? (
                <Notice title="This screen is closed to operators" quiet>
                  <p>
                    The team, sign-in settings, new locations and the activity
                    log are for the restaurant’s own people.
                  </p>
                </Notice>
              ) : (
                <Notice title="This screen is not for your role" quiet>
                  <p>
                    Your role does not allow this. Ask the restaurant’s owner if
                    you need it.
                  </p>
                </Notice>
              )}
            </main>
          )}
        </div>

        {tabs.length > 1 ? (
          <nav
            aria-label="Main sections"
            data-bottom-bar
            className="bg-card border-line sticky bottom-0 flex border-t md:hidden"
          >
            {tabs.map((section) => {
              const Icon = icons[section.id];
              const here = current?.id === section.id;
              return (
                <Link
                  key={section.id}
                  href={adminHref(section.path, kept)}
                  aria-current={here ? "page" : undefined}
                  className={cn(
                    "flex min-h-[58px] flex-1 flex-col items-center justify-center gap-0.5 text-xs font-bold no-underline",
                    here ? "text-accd" : "text-ink2",
                  )}
                >
                  <Icon aria-hidden="true" className="size-[22px]" />
                  {section.tab}
                </Link>
              );
            })}
          </nav>
        ) : null}
      </div>

      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent
          side="left"
          className="bg-ink text-paper w-[min(300px,88vw)] gap-[18px] border-0 px-3.5 py-[18px]"
        >
          <SheetTitle className="font-heading text-paper px-1.5 text-[21px] font-extrabold tracking-[-0.03em]">
            Admin
          </SheetTitle>
          <SheetDescription className="sr-only">
            Sections, location and your account.
          </SheetDescription>
          {switcher}
          <Sections
            mine={mine}
            current={current}
            locationId={kept}
            onGo={() => setNavOpen(false)}
          />
          <div className="grid flex-none gap-2.5">
            {statusLine}
            {person}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

"use client";

import { useQueries, useQueryClient } from "@tanstack/react-query";
import {
  EllipsisIcon,
  ExternalLinkIcon,
  GripVerticalIcon,
  ImageIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  archiveMenuCategory,
  createMenuCategory,
  reorderMenuCategories,
  restoreMenuCategory,
  updateMenuCategory,
  useListMenuCategories,
} from "@/api/generated/endpoints/menu-category-controller/menu-category-controller";
import {
  archiveMenuItem,
  clearMenuItemLocationSettings,
  getListMenuItemLocationSettingsQueryOptions,
  getListMenuItemsQueryOptions,
  reorderMenuItems,
  restoreMenuItem,
  setMenuItemAvailability,
  setMenuItemLocationSettings,
} from "@/api/generated/endpoints/menu-item-controller/menu-item-controller";
import { useGetLocation } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import {
  getGetLocationMenuQueryKey,
  useGetLocationMenu,
} from "@/api/generated/endpoints/public-menu-controller/public-menu-controller";
import type { CategoryResponse, ItemResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
import {
  Button,
  buttonClass,
  IconButton,
  LinkButton,
} from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { SearchBox } from "@/components/admin/filters";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Segmented } from "@/components/admin/segmented";
import { Switch } from "@/components/admin/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatMoney } from "@/lib/money";
import { adminHref, useMyLocations, useScreenLocation } from "../locations";
import { atLeast } from "../permissions";
import { CategoryDialog } from "./menu-dialogs";
import {
  active,
  archived,
  itemCount,
  matches,
  menuProblem,
  type Part,
  reach,
  versionTag,
} from "./menu-rules";
import { OptionGroups } from "./option-groups";
import {
  atLocation,
  fromGuestMenu,
  soldOutRequest,
  stockWords,
} from "./stock-rules";
import { useReorder } from "./use-reorder";

type Asking =
  | { kind: "category"; category?: CategoryResponse }
  | { kind: "archive-category"; category: CategoryResponse }
  | { kind: "archive-item"; item: ItemResponse };

const handleClass =
  "inline-flex h-11 w-8 flex-none cursor-grab touch-none items-center justify-center border-0 bg-transparent p-0 text-inherit opacity-70 hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-30 [&_svg]:size-5";

/** Lists that are not a category: every dish, and the ones sold out now. */
const EVERY = "every";
const SOLD_OUT = "sold-out";

/** The small menu behind "⋯", for what is done now and then. */
function More({
  label,
  className,
  actions,
}: {
  label: string;
  className?: string;
  actions: {
    label: string;
    onClick: () => void;
    destructive?: boolean;
    /** Only on a phone, where it has no link of its own. */
    phone?: boolean;
  }[];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        className={buttonClass(
          "ghost",
          false,
          `size-11 flex-none p-0 ${className ?? ""}`,
        )}
      >
        <EllipsisIcon aria-hidden="true" className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            variant={action.destructive ? "destructive" : "default"}
            className={`min-h-11 px-3 ${action.phone ? "md:hidden" : ""}`}
            onClick={action.onClick}
          >
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One entry of the list of categories. */
function Entry({
  name,
  count,
  here,
  alert = false,
  beside = false,
  onClick,
}: {
  name: string;
  count: number;
  here: boolean;
  /** Worth a look: its count stands out. */
  alert?: boolean;
  /** It shares its row with a handle, and takes the rest of it. */
  beside?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-current={here ? "true" : undefined}
      onClick={onClick}
      className={`flex min-h-11 ${beside ? "min-w-0 flex-1" : "w-full flex-none max-lg:w-auto"} cursor-pointer items-center justify-between gap-2 rounded-md px-3 text-left font-semibold max-lg:border max-lg:whitespace-nowrap lg:border-0 ${here ? "bg-ink text-paper border-ink" : "text-ink border-line max-lg:bg-card hover:bg-soft lg:bg-transparent"}`}
    >
      {name}
      <span
        className={`text-[13px] font-bold ${alert ? "bg-badbg text-badtx rounded px-1.5" : "opacity-80"}`}
      >
        <span aria-hidden="true">{count}</span>
        <span className="sr-only">{`, ${itemCount(count)}`}</span>
      </span>
    </button>
  );
}

/** A list of dishes with one tick for all of them. */
function ItemsCard({
  label,
  title,
  all,
  actions,
  children,
}: {
  label: string;
  title: string;
  all:
    | { ticked: boolean; some: boolean; onChange: (on: boolean) => void }
    | undefined;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card aria-label={label} className="min-w-0">
      <div
        className={`flex min-h-14 items-center gap-x-4 py-1.5 pr-2 ${all ? "pl-1" : "pl-4"}`}
      >
        {all ? (
          <label className="-mr-3 flex size-11 flex-none cursor-pointer items-center justify-center">
            <input
              type="checkbox"
              aria-label={`Choose all: ${title}`}
              className="accent-ink size-5"
              checked={all.ticked}
              ref={(box) => {
                if (box) box.indeterminate = all.some && !all.ticked;
              }}
              onChange={({ target }) => all.onChange(target.checked)}
            />
          </label>
        ) : null}
        <h2 className="min-w-0 flex-1 text-[17px] font-bold">{title}</h2>
        {actions ? (
          <span className="flex items-center gap-x-4 pr-1">{actions}</span>
        ) : null}
      </div>
      {children}
    </Card>
  );
}

/** The whole menu on one screen: categories, their items, and the archive. */
export function MenuScreen() {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const { locationId, location, ready } = useScreenLocation();
  const { locations } = useMyLocations(profile);
  const place = useGetLocation(locationId ?? "", {
    query: { enabled: Boolean(locationId) },
  }).data?.data;
  const currency = place?.currency;
  const queries = useQueryClient();
  const router = useRouter();

  const [asked, setPart] = useState<Part>();
  const askedView = useSearchParams().get("view");
  const [view, setView] = useState<"items" | "groups" | "archived">(
    askedView === "groups" ? "groups" : "items",
  );
  // The screen can be kept as it was while another page is open, so a link
  // that asks for the option groups is followed when it arrives too.
  useEffect(() => {
    if (askedView === "groups") setView("groups");
    if (askedView === SOLD_OUT) {
      setView("items");
      setChosen(SOLD_OUT);
    }
  }, [askedView]);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string>();
  /** The dishes ticked, for one press that changes them all. */
  const [picked, setPicked] = useState<readonly string[]>([]);
  /** While the order is being changed, handles stand where the ticks were. */
  const [moving, setMoving] = useState(false);
  /** Dishes changed here: their own settings are newer than the guests' menu. */
  const [touched, setTouched] = useState<readonly string[]>([]);
  const [asking, setAsking] = useState<Asking>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  // The screen opens on the shared menu, or on the location's own menu when
  // only that one holds anything. Once it has opened, the person chooses.
  const shared = useListMenuCategories(undefined, {
    query: { enabled: ready && !asked },
  });
  const sharedEmpty =
    shared.isSuccess && active(shared.data.data ?? []).length === 0;
  const own = useListMenuCategories(
    { locationId },
    { query: { enabled: !asked && sharedEmpty && Boolean(locationId) } },
  );
  const ownFilled = active(own.data?.data ?? []).length > 0;
  const part = asked ?? (sharedEmpty && ownFilled ? "own" : "shared");
  const opened =
    (shared.isFetched && !sharedEmpty) ||
    (sharedEmpty && (own.isFetched || !locationId));
  if (!asked && opened) setPart(part);

  // An owner changes any part. A manager changes their location's own part.
  const mayChange = part === "own" || atLeast(profile, "OWNER");
  const whom = reach(part, location?.name);
  const menuOf = part === "own" ? locationId : undefined;

  const list = useListMenuCategories(
    part === "own" ? { locationId } : undefined,
    {
      query: {
        enabled: ready && opened && (part === "shared" || Boolean(locationId)),
      },
    },
  );
  const categories = list.data?.data ?? [];
  const itemLists = useQueries({
    queries: categories.map((category) =>
      getListMenuItemsQueryOptions({ categoryId: category.id ?? "" }),
    ),
  });
  const itemsOf = (category: CategoryResponse | undefined) =>
    itemLists[categories.findIndex((entry) => entry.id === category?.id)]?.data
      ?.data ?? [];
  const itemsLoading = itemLists.some((query) => query.isPending);
  const itemsError = itemLists.find((query) => query.error)?.error;

  const shown = active(categories);
  const current = shown.find((category) => category.id === chosen) ?? shown[0];
  const currentItems = active(itemsOf(current));
  const everyItem = shown.flatMap((category) =>
    active(itemsOf(category)).map((item) => ({ item, category })),
  );

  const refresh = () =>
    queries.invalidateQueries({
      predicate: ({ queryKey }) =>
        typeof queryKey[0] === "string" &&
        (queryKey[0].startsWith("/api/v1/menu/") ||
          queryKey[0] === getGetLocationMenuQueryKey(locationId ?? "")[0]),
    });

  /** Makes a change, then reads the menu again whether or not it worked. */
  async function change(action: () => Promise<unknown>) {
    setProblem(undefined);
    try {
      await action();
    } finally {
      await refresh();
    }
  }
  /** The same for a change made straight from the list: says why it failed. */
  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await change(action);
    } catch (error) {
      setProblem(menuProblem(error));
      throw error;
    } finally {
      setBusy(false);
    }
  }

  const categoryOrder = useReorder({
    items: shown,
    disabled: !mayChange || shown.length < 2,
    onSave: (ids) => {
      // Keep the category being worked on open, wherever it ends up.
      setChosen(current?.id);
      return act(() =>
        reorderMenuCategories({ locationId: menuOf, categoryIds: ids }),
      );
    },
  });
  const itemOrder = useReorder({
    items: currentItems,
    disabled: !mayChange || currentItems.length < 2,
    onSave: (ids) =>
      act(() =>
        reorderMenuItems({ categoryId: current?.id ?? "", itemIds: ids }),
      ),
  });

  const money = (amount: string | undefined) =>
    currency ? formatMoney({ amount, currency }) : (amount ?? "");
  const only = (item: ItemResponse) =>
    part === "shared" && item.locationId
      ? `${locations.find(({ id }) => id === item.locationId)?.name ?? "One location"} only`
      : undefined;

  const itemHref = (item: ItemResponse) =>
    `${adminHref(`/menu/items/${item.id}`, locationId)}${locationId ? "&" : "?"}category=${item.categoryId}`;

  const found = search.trim()
    ? everyItem.filter(({ item }) => matches(item, search))
    : undefined;

  // What guests here get for the whole menu, in one answer. It is enough to
  // say what is sold out.
  const guestMenu = useGetLocationMenu(locationId ?? "", {
    query: { enabled: Boolean(locationId) },
  }).data?.data;
  const guests =
    guestMenu &&
    new Map(
      guestMenu.categories
        ?.flatMap((category) => category.items ?? [])
        .map((item) => [item.id, item]),
    );
  // For each shared item of the open category or the search, and each one just
  // changed, its own price and stock at this location where it has them.
  const listed = found
    ? found.map(({ item }) => item)
    : chosen === EVERY || chosen === SOLD_OUT
      ? []
      : currentItems;
  const onScreen = everyItem
    .map(({ item }) => item)
    .filter(
      (item) =>
        !item.locationId &&
        item.id &&
        (listed.includes(item) || touched.includes(item.id)),
    );
  const ownSettings = useQueries({
    queries: (locationId && view === "items" ? onScreen : []).map((item) =>
      getListMenuItemLocationSettingsQueryOptions(item.id ?? ""),
    ),
  });
  const settings = new Map(
    onScreen.map(({ id }, index) => [id, ownSettings[index]?.data?.data]),
  );
  const stockOf = (item: ItemResponse) => {
    const known = settings.get(item.id);
    return known || item.locationId
      ? atLocation(
          item,
          known?.find((one) => one.locationId === locationId),
        )
      : fromGuestMenu(item, guests);
  };
  /** Whether its stock can be changed here. */
  const stockable = (item: ItemResponse) =>
    Boolean(locationId) && (!item.locationId || item.locationId === locationId);

  /** In stock or sold out, for the location on screen. */
  async function saveStock(item: ItemResponse, inStock: boolean) {
    const id = item.id ?? "";
    if (!locationId) return;
    if (item.locationId) {
      await setMenuItemAvailability(
        id,
        inStock
          ? { availability: "AVAILABLE" }
          : soldOutRequest(new Date(), place),
        ifMatch(versionTag(item)),
      );
      return;
    }
    // Its own price here is sent along, or it would be lost: read it now.
    const fresh = await queries.fetchQuery({
      ...getListMenuItemLocationSettingsQueryOptions(id),
      staleTime: 0,
    });
    const price = fresh.data.find(
      (one) => one.locationId === locationId,
    )?.price;
    if (!inStock)
      await setMenuItemLocationSettings(id, locationId, {
        price,
        ...soldOutRequest(new Date(), place),
      });
    // Back to what every location has, unless the item itself is off.
    else if ((item.availability ?? "AVAILABLE") !== "AVAILABLE")
      await setMenuItemLocationSettings(id, locationId, {
        price,
        availability: "AVAILABLE",
      });
    else if (price)
      await setMenuItemLocationSettings(id, locationId, { price });
    else await clearMenuItemLocationSettings(id, locationId);
  }
  const touch = (items: readonly ItemResponse[]) =>
    setTouched((before) => [
      ...new Set([...before, ...items.flatMap(({ id }) => id ?? [])]),
    ]);
  const setStock = (item: ItemResponse, inStock: boolean) =>
    act(async () => {
      await saveStock(item, inStock);
      touch([item]);
    });

  const soldOut = everyItem.filter(
    ({ item }) => stockOf(item).availability === "SOLD_OUT",
  );
  // A hidden dish is off the menu on purpose, so a press for many leaves it.
  const pickable = (item: ItemResponse) =>
    stockable(item) && stockOf(item).availability !== "HIDDEN";
  const pickedItems = everyItem
    .map(({ item }) => item)
    .filter((item) => picked.includes(item.id ?? "") && pickable(item));

  /** The same for every ticked dish. What could not be saved stays ticked. */
  async function setStockOfPicked(inStock: boolean) {
    const wanted = inStock ? "AVAILABLE" : "SOLD_OUT";
    const items = pickedItems.filter(
      (item) => stockOf(item).availability !== wanted,
    );
    setBusy(true);
    setProblem(undefined);
    const results = await Promise.allSettled(
      items.map((item) => saveStock(item, inStock)),
    );
    const failed = results.flatMap((result, index) =>
      result.status === "rejected"
        ? [{ item: items[index], reason: result.reason as unknown }]
        : [],
    );
    touch(items);
    await refresh();
    setPicked(failed.flatMap(({ item }) => item?.id ?? []));
    if (failed.length > 0)
      setProblem(
        `${failed.map(({ item }) => item?.name).join(", ")}: ${menuProblem(failed[0]?.reason)}`,
      );
    setBusy(false);
  }

  /** A list in place of a category. */
  const listing =
    chosen === EVERY
      ? { title: "All dishes", rows: everyItem }
      : chosen === SOLD_OUT
        ? { title: "Sold out", rows: soldOut }
        : undefined;
  /** The one tick for a whole list, where its stock can be changed. */
  const allTicked = (items: readonly ItemResponse[]) => {
    const some = items.filter(pickable);
    if (some.length === 0) return undefined;
    const ticked = some.filter(({ id }) => picked.includes(id ?? ""));
    return {
      ticked: ticked.length === some.length,
      some: ticked.length > 0,
      onChange: (on: boolean) => pick(some, on),
    };
  };
  const startMoving = () => {
    setPicked([]);
    setMoving(true);
  };
  const pick = (items: readonly ItemResponse[], on: boolean) => {
    const ids = items.flatMap(({ id }) => id ?? []);
    setPicked((before) => [
      ...before.filter((id) => !ids.includes(id)),
      ...(on ? ids : []),
    ]);
  };

  const itemRow = (
    item: ItemResponse,
    /** Said on the row where several categories are listed together. */
    category?: CategoryResponse,
    movable = false,
  ) => (
    <li
      key={item.id}
      data-reorder-row={movable ? "" : undefined}
      data-item={item.name}
      className={`border-line flex items-center gap-x-3 border-t py-2 pr-2 pl-1 max-md:gap-x-2 ${itemOrder.dragging === item.id || picked.includes(item.id ?? "") ? "bg-soft" : ""}`}
    >
      {movable ? (
        <button
          type="button"
          aria-label={`Move ${item.name}`}
          aria-describedby="menu-move-help"
          className={`${handleClass} text-mut`}
          {...itemOrder.handle(item)}
        >
          <GripVerticalIcon aria-hidden="true" />
        </button>
      ) : locationId ? (
        <label className="flex size-11 flex-none cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            aria-label={`Choose ${item.name}`}
            className="accent-ink size-5"
            checked={picked.includes(item.id ?? "")}
            disabled={busy || !pickable(item)}
            onChange={({ target }) => pick([item], target.checked)}
          />
        </label>
      ) : null}
      <span
        className={`text-mut flex size-[52px] flex-none items-center justify-center overflow-hidden rounded-md max-md:hidden ${picked.includes(item.id ?? "") ? "bg-card" : "bg-soft"}`}
      >
        {item.imageUrl ? (
          // biome-ignore lint/performance/noImgElement: the photo's host is the backend's storage, which this app does not resize
          <img
            src={item.imageUrl}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <ImageIcon aria-hidden="true" className="size-5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <Link
          href={itemHref(item)}
          className="flex min-h-6 items-center leading-[1.3] font-bold no-underline hover:underline"
        >
          {item.name}
        </Link>
        {item.description ? (
          <span className="text-mut block truncate text-[13px] max-md:hidden">
            {item.description}
          </span>
        ) : null}
        {category ? (
          <span className="text-mut block text-[13px]">In {category.name}</span>
        ) : null}
        {only(item) ? (
          <span className="block text-[13px] font-semibold">{only(item)}</span>
        ) : null}
        {stockOf(item).availability === "AVAILABLE" ? null : (
          <Chip
            tone={stockOf(item).availability === "HIDDEN" ? "warn" : "bad"}
            className="mt-1"
          >
            {stockWords(
              stockOf(item).availability,
              stockOf(item).soldOutUntil,
              place?.timeZone,
            )}
            {stockOf(item).ownStock ? ` at ${location?.name}` : ""}
          </Chip>
        )}
      </span>
      <span className="ml-auto text-right font-bold tabular-nums">
        {money(stockOf(item).price)}
        {stockOf(item).ownPrice ? (
          <span className="text-mut block text-[13px] font-semibold">
            {location?.name} price
          </span>
        ) : null}
      </span>
      {stockable(item) ? (
        <Switch
          label={`${item.name} in stock at ${location?.name}`}
          checked={stockOf(item).availability === "AVAILABLE"}
          disabled={busy}
          onClick={() =>
            void setStock(
              item,
              stockOf(item).availability !== "AVAILABLE",
            ).catch(() => {})
          }
        />
      ) : null}
      {mayChange ? (
        <More
          label={`More for ${item.name}`}
          // On a phone its name opens the editor, which can archive it.
          className="max-md:hidden"
          actions={[
            { label: "Edit", onClick: () => router.push(itemHref(item)) },
            {
              label: "Archive",
              destructive: true,
              onClick: () => setAsking({ kind: "archive-item", item }),
            },
          ]}
        />
      ) : null}
    </li>
  );

  const goneCategories = archived(categories);
  const goneItems = categories.flatMap((category) =>
    archived(itemsOf(category)).map((item) => ({ item, category })),
  );

  return (
    <PageMain>
      <PageHeader title="Menu">
        <a
          href="/menu"
          target="_blank"
          rel="noreferrer"
          className={buttonClass("outline")}
        >
          <ExternalLinkIcon aria-hidden="true" className="size-[18px]" />
          Preview
          <span className="sr-only">
            {" "}
            the storefront's menu (opens in a new tab)
          </span>
        </a>
        {mayChange ? (
          current ? (
            <Link
              href={`${adminHref("/menu/items/new", locationId)}${locationId ? "&" : "?"}category=${current.id}&part=${part}`}
              className={buttonClass("primary")}
            >
              <PlusIcon aria-hidden="true" className="size-[18px]" />
              Add item
            </Link>
          ) : (
            <Button variant="primary" disabled>
              <PlusIcon aria-hidden="true" className="size-[18px]" />
              Add item
            </Button>
          )
        ) : null}
      </PageHeader>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Segmented
          label="Which menu"
          value={part}
          onChange={(next) => {
            setPart(next);
            setChosen(undefined);
            setPicked([]);
            setMoving(false);
            setProblem(undefined);
          }}
          options={[
            { value: "shared", label: "Every location" },
            {
              value: "own",
              label: `${location?.name ?? "This location"} only`,
              disabled: !locationId,
            },
          ]}
        />
        <Segmented
          label="Menu parts"
          value={view}
          onChange={setView}
          options={[
            { value: "items", label: "Items" },
            { value: "groups", label: "Option groups" },
            { value: "archived", label: "Archived" },
          ]}
        />
        <span className="flex-1 max-md:hidden" />
        {view === "items" ? (
          <SearchBox
            label="Search the menu"
            placeholder="Search the menu"
            value={search}
            onSearch={setSearch}
          />
        ) : null}
      </div>

      {mayChange ? null : (
        <Notice quiet tone="warn">
          <p>
            Only an owner changes the menu every location shows. You can change
            your own location's menu.
          </p>
        </Notice>
      )}

      {problem ? (
        <Notice title="Not saved">
          <p>{problem}</p>
        </Notice>
      ) : null}
      {list.error || itemsError ? (
        <ProblemNotice
          error={list.error ?? itemsError}
          title="The menu could not be loaded"
          onRetry={() => void refresh()}
        />
      ) : null}
      <p className="sr-only" role="status">
        {categoryOrder.said} {itemOrder.said}
      </p>
      <p id="menu-move-help" className="sr-only">
        Drag to move, or press the up and down arrow keys. The new order is
        saved by itself.
      </p>

      {view === "items" ? (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-[clamp(10px,1.4vw,16px)] lg:grid-cols-[230px_minmax(0,1fr)]">
          {/* On a phone the categories are one row that slides, so the dishes
              come first. They stand in a column while their order changes. */}
          <section
            aria-label="Categories"
            className={
              moving
                ? "bg-card border-line rounded-lg border p-2.5"
                : "lg:bg-card lg:border-line min-w-0 max-lg:-mx-4 lg:rounded-lg lg:border lg:p-2.5"
            }
          >
            {list.isPending ? (
              <p className="text-mut px-4 py-2 text-sm">Loading…</p>
            ) : (
              <div
                className={
                  moving
                    ? "grid gap-0.5"
                    : "relative flex gap-1.5 overflow-x-auto max-lg:px-4 max-lg:py-1 lg:grid lg:gap-0.5"
                }
              >
                {shown.length === 0 ? (
                  <p className="text-mut px-2.5 py-2 text-sm">
                    No categories on this menu yet.
                  </p>
                ) : moving ? null : (
                  <>
                    <Entry
                      name="All dishes"
                      count={everyItem.length}
                      here={chosen === EVERY}
                      onClick={() => setChosen(EVERY)}
                    />
                    {soldOut.length > 0 || chosen === SOLD_OUT ? (
                      <Entry
                        name="Sold out"
                        count={soldOut.length}
                        alert
                        here={chosen === SOLD_OUT}
                        onClick={() => setChosen(SOLD_OUT)}
                      />
                    ) : null}
                  </>
                )}
                <ul
                  ref={(node) => {
                    categoryOrder.container.current = node;
                  }}
                  className="contents list-none"
                >
                  {categoryOrder.order.map((category) => (
                    <li
                      key={category.id}
                      data-reorder-row=""
                      className={`flex flex-none items-center rounded-md ${categoryOrder.dragging === category.id ? "outline-acc outline-2" : ""}`}
                    >
                      {moving ? (
                        <button
                          type="button"
                          aria-label={`Move ${category.name}`}
                          aria-describedby="menu-move-help"
                          className={handleClass}
                          {...categoryOrder.handle(category)}
                        >
                          <GripVerticalIcon aria-hidden="true" />
                        </button>
                      ) : null}
                      <Entry
                        beside
                        name={category.name ?? ""}
                        count={active(itemsOf(category)).length}
                        here={!listing && category.id === current?.id}
                        onClick={() => setChosen(category.id)}
                      />
                    </li>
                  ))}
                </ul>
                {mayChange && !moving ? (
                  <Button
                    variant="ghost"
                    className="flex-none justify-start whitespace-nowrap"
                    onClick={() => setAsking({ kind: "category" })}
                  >
                    <PlusIcon aria-hidden="true" className="size-[18px]" />
                    Add category
                  </Button>
                ) : null}
              </div>
            )}
          </section>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
            {found || listing ? (
              <ItemsCard
                label={found ? "Search results" : (listing?.title ?? "")}
                title={
                  found
                    ? `${itemCount(found.length)} for “${search.trim()}”`
                    : (listing?.title ?? "")
                }
                all={allTicked(
                  (found ?? listing?.rows ?? []).map(({ item }) => item),
                )}
              >
                {(found ?? listing?.rows ?? []).length === 0 ? (
                  found ? null : (
                    <p className="text-mut border-line border-t px-4 py-4 text-sm">
                      {itemsLoading ? "Loading…" : "Nothing is sold out."}
                    </p>
                  )
                ) : (
                  <ul className="m-0 list-none p-0">
                    {(found ?? listing?.rows ?? []).map(({ item, category }) =>
                      itemRow(item, category),
                    )}
                  </ul>
                )}
              </ItemsCard>
            ) : current ? (
              <ItemsCard
                label={`Items in ${current.name}`}
                title={current.name ?? ""}
                all={moving ? undefined : allTicked(currentItems)}
                actions={
                  mayChange ? (
                    moving ? (
                      <LinkButton onClick={() => setMoving(false)}>
                        Done
                      </LinkButton>
                    ) : (
                      <>
                        <LinkButton
                          className="max-md:hidden"
                          onClick={() => startMoving()}
                        >
                          Change order
                        </LinkButton>
                        <LinkButton
                          onClick={() =>
                            setAsking({ kind: "category", category: current })
                          }
                        >
                          Edit category
                        </LinkButton>
                        <More
                          label={`More for ${current.name}`}
                          actions={[
                            {
                              label: "Change order",
                              phone: true,
                              onClick: () => startMoving(),
                            },
                            {
                              label: "Archive category",
                              destructive: true,
                              onClick: () =>
                                setAsking({
                                  kind: "archive-category",
                                  category: current,
                                }),
                            },
                          ]}
                        />
                      </>
                    )
                  ) : null
                }
              >
                {currentItems.length === 0 ? (
                  <p className="text-mut border-line border-t px-4 py-4 text-sm">
                    {itemsLoading
                      ? "Loading…"
                      : "No items in this category yet. Guests do not see an empty category."}
                  </p>
                ) : (
                  <ul
                    ref={(node) => {
                      itemOrder.container.current = node;
                    }}
                    className="m-0 list-none p-0"
                  >
                    {itemOrder.order.map((item) =>
                      itemRow(item, undefined, moving),
                    )}
                  </ul>
                )}
              </ItemsCard>
            ) : null}

            {/* One press for every ticked dish. */}
            {pickedItems.length > 0 && !moving ? (
              <section
                aria-label="Chosen dishes"
                className="bg-ink text-paper sticky bottom-4 z-10 flex items-center gap-2 rounded-lg p-2.5 pl-4 max-md:bottom-[74px]"
              >
                <b role="status" className="flex-1 whitespace-nowrap">
                  {pickedItems.length} chosen
                </b>
                <Button
                  variant="primary"
                  small
                  disabled={busy}
                  onClick={() => void setStockOfPicked(false)}
                >
                  Sold out today
                </Button>
                <Button
                  small
                  className="text-ink"
                  disabled={busy}
                  onClick={() => void setStockOfPicked(true)}
                >
                  In stock
                </Button>
                <IconButton
                  label="Choose none"
                  className="text-paper border-0 bg-transparent hover:bg-white/[0.14] max-md:hidden"
                  onClick={() => setPicked([])}
                >
                  <XIcon aria-hidden="true" />
                </IconButton>
              </section>
            ) : null}
          </div>
        </div>
      ) : view === "groups" ? (
        <OptionGroups
          key={part}
          part={part}
          view="groups"
          locationId={locationId}
          locationName={location?.name}
          mayChange={mayChange}
          currency={currency}
        />
      ) : (
        <div className="grid gap-[clamp(10px,1.4vw,16px)]">
          <Card aria-label="Archived categories">
            <div className="px-4 pt-3.5 pb-2.5">
              <h2 className="text-[17px] font-bold">Archived categories</h2>
              <p className="text-mut text-sm">
                Guests do not see these or their items. Bringing one back puts
                it last on the menu.
              </p>
            </div>
            {goneCategories.length === 0 ? (
              <p className="text-mut border-line border-t px-4 py-4 text-sm">
                No archived categories.
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {goneCategories.map((category) => (
                  <li
                    key={category.id}
                    className="border-line flex flex-wrap items-center justify-between gap-x-3 border-t px-4 py-1.5"
                  >
                    <span className="min-w-0">
                      <b>{category.name}</b>{" "}
                      <span className="text-mut text-[13px]">
                        {itemCount(itemsOf(category).length)}
                      </span>
                    </span>
                    {mayChange ? (
                      <Button
                        small
                        disabled={busy}
                        onClick={() =>
                          void act(() =>
                            restoreMenuCategory(
                              category.id ?? "",
                              ifMatch(versionTag(category)),
                            ),
                          ).catch(() => {})
                        }
                      >
                        Bring back
                        <span className="sr-only"> {category.name}</span>
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card aria-label="Archived items">
            <div className="px-4 pt-3.5 pb-2.5">
              <h2 className="text-[17px] font-bold">Archived items</h2>
              <p className="text-mut text-sm">
                Bringing one back puts it last in its category.
              </p>
            </div>
            {goneItems.length === 0 ? (
              <p className="text-mut border-line border-t px-4 py-4 text-sm">
                {itemsLoading ? "Loading…" : "No archived items."}
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {goneItems.map(({ item, category }) => (
                  <li
                    key={item.id}
                    className="border-line flex flex-wrap items-center justify-between gap-x-3 border-t px-4 py-1.5"
                  >
                    <span className="min-w-0">
                      <b>{item.name}</b>{" "}
                      <span className="text-mut text-[13px]">
                        {money(item.price)} · in {category.name}
                        {category.archived ? ", which is archived" : ""}
                        {only(item) ? ` · ${only(item)}` : ""}
                      </span>
                    </span>
                    {mayChange ? (
                      <Button
                        small
                        disabled={busy || category.archived}
                        title={
                          category.archived
                            ? "Bring its category back first"
                            : undefined
                        }
                        onClick={() =>
                          void act(() =>
                            restoreMenuItem(
                              item.id ?? "",
                              ifMatch(versionTag(item)),
                            ),
                          ).catch(() => {})
                        }
                      >
                        Bring back<span className="sr-only"> {item.name}</span>
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <OptionGroups
            key={part}
            part={part}
            view="archived"
            locationId={locationId}
            locationName={location?.name}
            mayChange={mayChange}
            currency={currency}
          />
        </div>
      )}

      {asking?.kind === "category" ? (
        <CategoryDialog
          key={asking.category?.id ?? "new"}
          category={asking.category}
          reach={whom}
          onClose={() => setAsking(undefined)}
          onSave={(values) =>
            change(async () => {
              // The newest copy read, so a second try after a refusal can work.
              const fresh =
                categories.find(({ id }) => id === asking.category?.id) ??
                asking.category;
              if (fresh)
                await updateMenuCategory(
                  fresh.id ?? "",
                  values,
                  ifMatch(versionTag(fresh)),
                );
              else {
                const made = await createMenuCategory({
                  ...values,
                  kitchenIcon: values.kitchenIcon ?? undefined,
                  kitchenColor: values.kitchenColor ?? undefined,
                  kitchenSlow: values.kitchenSlow ?? undefined,
                  locationId: menuOf,
                });
                setChosen(made.data.id);
              }
            })
          }
        />
      ) : null}
      {asking?.kind === "archive-category" ? (
        <ArchiveDialog
          name={asking.category.name ?? ""}
          what="category"
          onClose={() => setAsking(undefined)}
          onArchive={() =>
            change(() =>
              archiveMenuCategory(
                asking.category.id ?? "",
                ifMatch(versionTag(asking.category)),
              ),
            )
          }
        >
          Guests stop seeing <b>{asking.category.name}</b> and its{" "}
          {itemCount(active(itemsOf(asking.category)).length)} straight away,
          for <b>{whom}</b>. Past orders keep them. You can bring it back from
          Archived.
        </ArchiveDialog>
      ) : null}
      {asking?.kind === "archive-item" ? (
        <ArchiveDialog
          name={asking.item.name ?? ""}
          what="item"
          onClose={() => setAsking(undefined)}
          onArchive={() =>
            change(() =>
              archiveMenuItem(
                asking.item.id ?? "",
                ifMatch(versionTag(asking.item)),
              ),
            )
          }
        >
          Guests stop seeing <b>{asking.item.name}</b> straight away, for{" "}
          <b>{only(asking.item) ?? whom}</b>. Past orders keep it. You can bring
          it back from Archived.
        </ArchiveDialog>
      ) : null}
    </PageMain>
  );
}

function ArchiveDialog({
  name,
  what,
  children,
  onArchive,
  onClose,
}: {
  name: string;
  what: "category" | "item";
  children: React.ReactNode;
  onArchive: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  return (
    <ConfirmDialog
      open
      title={`Archive ${name}?`}
      action={`Archive ${what}`}
      busyAction="Archiving…"
      busy={busy}
      onClose={onClose}
      onConfirm={async () => {
        setBusy(true);
        setProblem(undefined);
        try {
          await onArchive();
          onClose();
        } catch (error) {
          setProblem(menuProblem(error));
        } finally {
          setBusy(false);
        }
      }}
      fields={
        problem ? (
          <Notice title="Not archived">
            <p>{problem}</p>
          </Notice>
        ) : undefined
      }
    >
      <p>{children}</p>
    </ConfirmDialog>
  );
}

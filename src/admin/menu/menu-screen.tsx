"use client";

import { useQueries, useQueryClient } from "@tanstack/react-query";
import {
  ExternalLinkIcon,
  GripVerticalIcon,
  ImageIcon,
  PlusIcon,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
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
import type { CategoryResponse, ItemResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
import {
  Button,
  buttonClass,
  LinkButton,
  linkClass,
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
import { formatMoney } from "@/lib/money";
import { adminHref, useMyLocations, useScreenLocation } from "../locations";
import { atLeast } from "../permissions";
import { CategoryDialog } from "./menu-dialogs";
import {
  active,
  archived,
  itemCount,
  matches,
  menuCount,
  menuProblem,
  type Part,
  placeWords,
  reach,
  versionTag,
} from "./menu-rules";
import { OptionGroups } from "./option-groups";
import { atLocation, soldOutRequest, stockWords } from "./stock-rules";
import { useReorder } from "./use-reorder";

type Asking =
  | { kind: "category"; category?: CategoryResponse }
  | { kind: "archive-category"; category: CategoryResponse }
  | { kind: "archive-item"; item: ItemResponse };

const handleClass =
  "inline-flex h-11 w-8 flex-none cursor-grab touch-none items-center justify-center border-0 bg-transparent p-0 text-inherit opacity-70 hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-30 [&_svg]:size-5";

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

  const [asked, setPart] = useState<Part>();
  const askedView = useSearchParams().get("view");
  const [view, setView] = useState<"items" | "groups" | "archived">(
    askedView === "groups" ? "groups" : "items",
  );
  // The screen can be kept as it was while another page is open, so a link
  // that asks for the option groups is followed when it arrives too.
  useEffect(() => {
    if (askedView === "groups") setView("groups");
  }, [askedView]);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string>();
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
  const totalItems = shown.reduce(
    (sum, category) => sum + active(itemsOf(category)).length,
    0,
  );

  const refresh = () =>
    queries.invalidateQueries({
      predicate: ({ queryKey }) =>
        typeof queryKey[0] === "string" &&
        queryKey[0].startsWith("/api/v1/menu/"),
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
    ? shown.flatMap((category) =>
        active(itemsOf(category))
          .filter((item) => matches(item, search))
          .map((item) => ({ item, category })),
      )
    : undefined;

  // What this location's guests get for each shared item on screen: its own
  // price and stock where it has them.
  const onScreen = (
    found ? found.map(({ item }) => item) : currentItems
  ).filter((item) => !item.locationId && item.id);
  const ownSettings = useQueries({
    queries: (locationId && view === "items" ? onScreen : []).map((item) =>
      getListMenuItemLocationSettingsQueryOptions(item.id ?? ""),
    ),
  });
  const settingsOf = (item: ItemResponse) =>
    item.locationId
      ? undefined
      : ownSettings[
          onScreen.findIndex(({ id }) => id === item.id)
        ]?.data?.data.find((one) => one.locationId === locationId);
  /** In stock or sold out, for the location on screen, in one press. */
  const setStock = (item: ItemResponse, inStock: boolean) => {
    const id = item.id ?? "";
    if (!locationId) return Promise.resolve();
    if (item.locationId)
      return act(() =>
        setMenuItemAvailability(
          id,
          inStock
            ? { availability: "AVAILABLE" }
            : soldOutRequest(new Date(), place),
          ifMatch(versionTag(item)),
        ),
      );
    const price = settingsOf(item)?.price;
    return act(() => {
      if (!inStock)
        return setMenuItemLocationSettings(id, locationId, {
          price,
          ...soldOutRequest(new Date(), place),
        });
      // Back to what every location has, unless the item itself is off.
      if ((item.availability ?? "AVAILABLE") !== "AVAILABLE")
        return setMenuItemLocationSettings(id, locationId, {
          price,
          availability: "AVAILABLE",
        });
      return price
        ? setMenuItemLocationSettings(id, locationId, { price })
        : clearMenuItemLocationSettings(id, locationId);
    });
  };

  const stockOf = (item: ItemResponse) => atLocation(item, settingsOf(item));

  const itemRow = (
    item: ItemResponse,
    category: CategoryResponse,
    movable: boolean,
  ) => (
    <li
      key={item.id}
      data-reorder-row={movable ? "" : undefined}
      data-item={item.name}
      className={`border-line flex flex-wrap items-center gap-x-3 border-t py-2 pr-4 ${movable ? "pl-1" : "pl-4"} ${itemOrder.dragging === item.id ? "bg-soft" : ""}`}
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
      ) : null}
      <span className="bg-soft text-mut flex size-[52px] flex-none items-center justify-center overflow-hidden rounded-md">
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
      <span className="min-w-0 flex-[1_1_180px]">
        <Link
          href={itemHref(item)}
          className="block leading-[1.3] font-bold no-underline hover:underline"
        >
          {item.name}
        </Link>
        {item.description ? (
          <span className="text-mut block truncate text-[13px]">
            {item.description}
          </span>
        ) : null}
        {movable ? null : (
          <span className="text-mut block text-[13px]">In {category.name}</span>
        )}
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
      {locationId && (!item.locationId || item.locationId === locationId) ? (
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
        <span className="flex gap-3">
          <Link href={itemHref(item)} className={linkClass}>
            Edit<span className="sr-only"> {item.name}</span>
          </Link>
          <LinkButton onClick={() => setAsking({ kind: "archive-item", item })}>
            Archive<span className="sr-only"> {item.name}</span>
          </LinkButton>
        </span>
      ) : null}
    </li>
  );

  const goneCategories = archived(categories);
  const goneItems = categories.flatMap((category) =>
    archived(itemsOf(category)).map((item) => ({ item, category })),
  );

  return (
    <PageMain>
      <PageHeader
        title="Menu"
        sub={
          list.isSuccess && !itemsLoading
            ? `${menuCount(totalItems, shown.length)} · changes go live straight away`
            : "Changes go live straight away"
        }
      >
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
        <span className="flex-1" />
        {view === "items" ? (
          <SearchBox
            label="Search the menu"
            placeholder="Search the menu"
            value={search}
            onSearch={setSearch}
          />
        ) : null}
      </div>

      <Notice quiet tone={mayChange ? "info" : "warn"}>
        <p>
          {part === "shared" ? (
            <>
              This is the menu <b>every location</b> shows.{" "}
              {mayChange
                ? "A change here reaches all of them."
                : "Only an owner changes it. You can change your own location's menu."}
            </>
          ) : (
            <>
              This is the menu <b>{whom}</b> shows, on top of the shared one. A
              change here reaches no other location.
            </>
          )}
        </p>
      </Notice>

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
        <div className="flex flex-wrap items-start gap-[clamp(10px,1.4vw,16px)]">
          <Card
            aria-label="Categories"
            className="min-w-0 flex-[1_1_230px] p-2.5"
          >
            <p className="text-mut px-2.5 py-2 text-xs font-bold tracking-[0.08em] uppercase">
              Categories
            </p>
            {list.isPending ? (
              <p className="text-mut px-2.5 py-2 text-sm">Loading…</p>
            ) : shown.length === 0 ? (
              <p className="text-mut px-2.5 py-2 text-sm">
                No categories on this menu yet.
              </p>
            ) : (
              <ul
                ref={(node) => {
                  categoryOrder.container.current = node;
                }}
                className="m-0 list-none p-0"
              >
                {categoryOrder.order.map((category) => {
                  const here = category.id === current?.id;
                  return (
                    <li
                      key={category.id}
                      data-reorder-row=""
                      className={`flex items-center rounded-md ${here ? "bg-ink text-paper" : ""} ${categoryOrder.dragging === category.id ? "outline-acc outline-2" : ""}`}
                    >
                      {mayChange ? (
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
                      <button
                        type="button"
                        aria-current={here ? "true" : undefined}
                        onClick={() => setChosen(category.id)}
                        className={`flex min-h-11 flex-1 cursor-pointer items-center justify-between gap-2 border-0 bg-transparent pr-3 text-left font-semibold text-inherit ${mayChange ? "" : "pl-3"}`}
                      >
                        {category.name}
                        <span className="text-[13px] font-bold opacity-80">
                          <span className="sr-only">, </span>
                          {active(itemsOf(category)).length}
                          <span className="sr-only">
                            {active(itemsOf(category)).length === 1
                              ? " item"
                              : " items"}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {mayChange ? (
              <Button
                variant="ghost"
                className="mt-1 w-full justify-start"
                onClick={() => setAsking({ kind: "category" })}
              >
                <PlusIcon aria-hidden="true" className="size-[18px]" />
                Add category
              </Button>
            ) : null}
          </Card>

          {found ? (
            <Card
              aria-label="Search results"
              className="min-w-0 flex-[4_1_520px]"
            >
              <div className="px-4 pt-3.5 pb-2.5">
                <h2 className="text-[17px] font-bold">
                  {itemCount(found.length)} for “{search.trim()}”
                </h2>
                <p className="text-mut text-sm">
                  Clear the search to move items.
                </p>
              </div>
              <ul className="m-0 list-none p-0">
                {found.map(({ item, category }) =>
                  itemRow(item, category, false),
                )}
              </ul>
            </Card>
          ) : current ? (
            <Card
              aria-label={`Items in ${current.name}`}
              className="min-w-0 flex-[4_1_520px]"
            >
              <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2.5">
                <div className="min-w-0">
                  <h2 className="text-[17px] font-bold">{current.name}</h2>
                  <p className="text-mut text-sm">
                    {itemCount(currentItems.length)} ·{" "}
                    {placeWords(shown.indexOf(current), shown.length)}
                    {current.description ? ` · ${current.description}` : ""}
                  </p>
                </div>
                {mayChange ? (
                  <span className="flex flex-wrap justify-end gap-x-3">
                    <LinkButton
                      onClick={() =>
                        setAsking({ kind: "category", category: current })
                      }
                    >
                      Edit category
                    </LinkButton>
                    <LinkButton
                      onClick={() =>
                        setAsking({
                          kind: "archive-category",
                          category: current,
                        })
                      }
                    >
                      Archive category
                    </LinkButton>
                  </span>
                ) : null}
              </div>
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
                    itemRow(item, current, mayChange),
                  )}
                </ul>
              )}
            </Card>
          ) : null}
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

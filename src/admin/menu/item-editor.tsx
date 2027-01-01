"use client";

import { useQueries, useQueryClient } from "@tanstack/react-query";
import { CameraIcon, ImageIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ifMatch } from "@/api/etag";
import { useListMenuCategories } from "@/api/generated/endpoints/menu-category-controller/menu-category-controller";
import {
  archiveMenuItem,
  createMenuItem,
  getListMenuItemsQueryOptions,
  setMenuItemImage,
  signMenuItemImageUpload,
  updateMenuItem,
} from "@/api/generated/endpoints/menu-item-controller/menu-item-controller";
import {
  offerModifierGroups,
  useListModifierGroups,
} from "@/api/generated/endpoints/modifier-group-controller/modifier-group-controller";
import { useGetLocation } from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import { useGetLocationMenu } from "@/api/generated/endpoints/public-menu-controller/public-menu-controller";
import type { ItemResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Button, linkClass } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EditConflict } from "@/components/admin/edit-conflict";
import {
  Check,
  Field,
  Input,
  Select,
  Textarea,
} from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatMoney } from "@/lib/money";
import {
  DISH_PREVIEW,
  DISH_PREVIEW_READY,
} from "@/storefront/menu/dish-preview";
import { MarkFields, TicketLine } from "../kitchen-marks/mark-fields";
import { markOf } from "../kitchen-marks/marks";
import { adminHref, useMyLocations, useScreenLocation } from "../locations";
import { atLeast } from "../permissions";
import { isEditConflict } from "../problems";
import {
  noPictureStorage,
  pictureAccept,
  pictureProblem,
  pictureRefusal,
  sendPicture,
} from "../uploads/picture";
import {
  addTag,
  changesOf,
  checkForm,
  formOf,
  groupRule,
  hasErrors,
  type ItemErrors,
  type ItemForm,
  isDirty,
  maxTagLength,
  maxTags,
  tagSuggestions,
} from "./item-rules";
import { ItemStock } from "./item-stock";
import { active, menuProblem, typedPrice, versionTag } from "./menu-rules";

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/**
 * One dish: its photo, name, description, price, category, labels and the
 * option groups it offers, with a preview in the site's own theme.
 */
export function ItemEditor({
  itemId,
  uploadOrigin,
}: {
  /** The item to change, or none to add one. */
  itemId?: string;
  /** The picture storage this site may send photos to, or "" for none. */
  uploadOrigin: string;
}) {
  const router = useRouter();
  const queries = useQueryClient();
  const asked = useSearchParams();
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const { locationId, location, ready } = useScreenLocation();
  const { locations } = useMyLocations(profile);
  const currency = useGetLocation(locationId ?? "", {
    query: { enabled: Boolean(locationId) },
  }).data?.data.currency;

  // A new item goes in the part of the menu the person came from.
  const own = asked.get("part") === "own";
  const [made, setMade] = useState<ItemResponse>();
  const id = itemId ?? made?.id;
  const askedCategory = made?.categoryId ?? asked.get("category") ?? "";

  const shared = useListMenuCategories(undefined, {
    query: { enabled: ready },
  });
  const mine = useListMenuCategories(
    { locationId },
    { query: { enabled: ready && Boolean(locationId) } },
  );
  const categories = [...(shared.data?.data ?? []), ...(mine.data?.data ?? [])];
  const itemLists = useQueries({
    queries: categories.map((category) =>
      getListMenuItemsQueryOptions({ categoryId: category.id ?? "" }),
    ),
  });
  const everyItem = itemLists.flatMap((list) => list.data?.data ?? []);
  const loading =
    shared.isPending ||
    (Boolean(locationId) && mine.isPending) ||
    itemLists.some((list) => list.isPending);
  const loadError =
    shared.error ?? mine.error ?? itemLists.find((list) => list.error)?.error;
  const loaded = id ? everyItem.find((item) => item.id === id) : undefined;

  // The newest copy this screen has: from the list, or from its own last save.
  const [current, setCurrent] = useState<ItemResponse>();
  const item =
    current && (current.version ?? 0) >= (loaded?.version ?? 0)
      ? current
      : loaded;
  const [form, setForm] = useState<ItemForm>();
  const saved = formOf(item, askedCategory);
  const values = form ?? saved;
  const set = (change: Partial<ItemForm>) => setForm({ ...values, ...change });

  const category = categories.find(({ id }) => id === values.categoryId);
  const itemLocation = item ? item.locationId : own ? locationId : undefined;
  const reach = itemLocation
    ? `${location?.id === itemLocation ? location.name : "one location"} only`
    : "every location";
  const mayChange = Boolean(itemLocation) || atLeast(profile, "OWNER");
  const choosable = active(categories).filter((one) =>
    own ? one.locationId === locationId : !one.locationId,
  );

  // The groups it offers. The admin API cannot read them back, so they come
  // from the location's public menu, which lists only what guests can see.
  const publicMenu = useGetLocationMenu(locationId ?? "", {
    query: { enabled: Boolean(locationId) && Boolean(id) },
  });
  const publicItem = publicMenu.data?.data.categories
    ?.flatMap((one) => one.items ?? [])
    .find((one) => one.id === id);
  const offered: string[] | undefined = !id
    ? []
    : publicItem
      ? (publicItem.modifierGroupIds ?? [])
      : undefined;
  const sharedGroups = useListModifierGroups(undefined, {
    query: { enabled: ready },
  });
  const ownGroups = useListModifierGroups(
    { locationId: itemLocation },
    { query: { enabled: ready && Boolean(itemLocation) } },
  );
  const groups = active([
    ...(sharedGroups.data?.data ?? []),
    ...(itemLocation ? (ownGroups.data?.data ?? []) : []),
  ]);
  const [groupIds, setGroupIds] = useState<string[]>();
  const chosenGroups = groupIds ?? offered ?? [];
  const groupsDirty =
    groupIds !== undefined && !sameSet(groupIds, offered ?? []);

  const [errors, setErrors] = useState<ItemErrors>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [archiveProblem, setArchiveProblem] = useState<string>();

  // The photo. A new dish keeps the file until the dish itself is saved.
  const [waiting, setWaiting] = useState<{ file: File; url: string }>();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoProblem, setPhotoProblem] = useState<string>();
  const [noStorage, setNoStorage] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const photoUrl = waiting?.url ?? item?.imageUrl;

  const dirty =
    isDirty(values, saved) || groupsDirty || (!id && Boolean(waiting));
  // Leaving is asked about by the browser; the admin's links ask too.
  useEffect(() => {
    if (!dirty) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  const refresh = () =>
    queries.invalidateQueries({
      predicate: ({ queryKey }) =>
        typeof queryKey[0] === "string" &&
        (queryKey[0].startsWith("/api/v1/menu/") ||
          queryKey[0].includes("/menu")),
    });

  async function sendPhoto(to: ItemResponse, file: File) {
    setPhotoBusy(true);
    setPhotoProblem(undefined);
    try {
      const shown = await sendPicture(file, {
        storage: uploadOrigin,
        sign: (request) => signMenuItemImageUpload(to.id ?? "", request),
        attach: (publicId) =>
          setMenuItemImage(to.id ?? "", { publicId }, ifMatch(versionTag(to))),
      });
      setCurrent(shown.data);
      setWaiting(undefined);
      return shown.data;
    } catch (error) {
      if (noPictureStorage(error)) setNoStorage(true);
      if (isEditConflict(error)) setConflict(true);
      setPhotoProblem(pictureProblem(error));
      return undefined;
    } finally {
      setPhotoBusy(false);
    }
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setPhotoProblem(undefined);
    const refusal = await pictureRefusal(file);
    if (refusal) return setPhotoProblem(refusal);
    if (item) {
      await sendPhoto(item, file);
      await refresh();
    } else setWaiting({ file, url: URL.createObjectURL(file) });
  }

  async function save() {
    const found = checkForm(values);
    setErrors(found);
    setDone(undefined);
    setProblem(undefined);
    if (hasErrors(found)) return;
    setBusy(true);
    try {
      let latest = item;
      if (!latest) {
        // The dish first: an upload belongs to a dish.
        latest = (
          await createMenuItem({
            categoryId: values.categoryId,
            locationId: itemLocation,
            name: values.name.trim(),
            price: typedPrice(values.price) ?? "",
            description: values.description.trim() || undefined,
            tags: values.tags,
            kitchenIcon: values.kitchenIcon ?? undefined,
            kitchenColor: values.kitchenColor ?? undefined,
            kitchenSlow: values.kitchenSlow ?? undefined,
          })
        ).data;
        setMade(latest);
        setCurrent(latest);
        window.history.replaceState(
          null,
          "",
          `${adminHref(`/menu/items/${latest.id}`, locationId)}${locationId ? "&" : "?"}category=${latest.categoryId}`,
        );
      } else {
        const changes = changesOf(values, saved);
        if (Object.keys(changes).length > 0) {
          latest = (
            await updateMenuItem(
              latest.id ?? "",
              changes,
              ifMatch(versionTag(latest)),
            )
          ).data;
          setCurrent(latest);
        }
      }
      if (groupsDirty && groupIds) {
        latest = (
          await offerModifierGroups(
            latest.id ?? "",
            { groupIds },
            ifMatch(versionTag(latest)),
          )
        ).data;
        setCurrent(latest);
      }
      setForm(undefined);
      setGroupIds(undefined);
      setConflict(false);
      const photo = waiting ? await sendPhoto(latest, waiting.file) : latest;
      setDone(
        photo
          ? "Saved. Guests see it now."
          : "The dish is saved. Its photo was not; you can send it again.",
      );
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      else setProblem(menuProblem(error));
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  // The preview is a page of the storefront in a frame, so the theme's code
  // stays out of the admin. It is told what to draw.
  const frame = useRef<HTMLIFrameElement>(null);
  const preview = {
    name: values.name,
    description: values.description,
    price: currency
      ? formatMoney({ amount: typedPrice(values.price), currency })
      : values.price,
    imageUrl: photoUrl,
    tags: values.tags,
  };
  const previewText = JSON.stringify(preview);
  const sendPreview = useRef(() => {});
  sendPreview.current = () =>
    frame.current?.contentWindow?.postMessage(
      { type: DISH_PREVIEW, dish: JSON.parse(previewText) },
      window.location.origin,
    );
  useEffect(() => {
    const ready = (event: MessageEvent) => {
      if (
        event.origin === window.location.origin &&
        event.data?.type === DISH_PREVIEW_READY
      )
        sendPreview.current();
    };
    window.addEventListener("message", ready);
    return () => window.removeEventListener("message", ready);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: sent again whenever what it shows changes
  useEffect(() => sendPreview.current(), [previewText]);

  const [typedTag, setTypedTag] = useState("");
  const tagList = useId();
  const suggestions = tagSuggestions(everyItem, values.tags);
  const putTag = (tag: string) => {
    set({ tags: addTag(values.tags, tag) });
    setTypedTag("");
  };

  const back = adminHref("/menu", locationId);
  const title = id ? item?.name || "Item" : "New item";

  if (loadError)
    return (
      <PageMain>
        <PageHeader title="Menu item" />
        <ProblemNotice
          error={loadError}
          title="The item could not be loaded"
          onRetry={() => void refresh()}
        />
      </PageMain>
    );
  if (!ready || loading)
    return (
      <PageMain>
        <PageHeader title="Menu item" />
        <p className="text-mut">Loading…</p>
      </PageMain>
    );
  if (id && !item)
    return (
      <PageMain>
        <PageHeader title="Menu item" />
        <Notice tone="warn" quiet title="This item is not on the menu">
          <p>
            It may have been removed, or belong to another location.{" "}
            <Link href={back} className={linkClass}>
              Back to the menu
            </Link>
          </p>
        </Notice>
      </PageMain>
    );

  return (
    <PageMain>
      <PageHeader
        title={title}
        sub={`${category ? `In ${category.name} · ` : ""}for ${reach} · changes go live straight away`}
      >
        {mayChange ? (
          <>
            <Button
              variant="ghost"
              disabled={!dirty || busy}
              onClick={() => {
                setForm(undefined);
                setGroupIds(undefined);
                setErrors({});
                setWaiting(undefined);
                setProblem(undefined);
              }}
            >
              Discard changes
            </Button>
            <Button variant="primary" busy={busy} onClick={() => void save()}>
              {busy ? "Saving…" : "Save item"}
            </Button>
          </>
        ) : null}
      </PageHeader>
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link
          href={back}
          className="font-semibold underline underline-offset-[3px]"
          onClick={(event) => {
            if (
              dirty &&
              !window.confirm(
                "You have changes that are not saved. Leave without saving them?",
              )
            )
              event.preventDefault();
          }}
        >
          Menu
        </Link>{" "}
        <span className="text-mut">
          / {category?.name ?? "…"} / {title}
        </span>
      </nav>

      {mayChange ? null : (
        <Notice quiet tone="warn">
          <p>
            This item is on the menu every location shows. Only an owner changes
            it.
          </p>
        </Notice>
      )}
      {conflict ? (
        <EditConflict
          onLoadNewer={() => {
            setCurrent(undefined);
            setConflict(false);
            void refresh();
          }}
        />
      ) : null}
      {problem ? (
        <Notice title="Not saved">
          <p>{problem}</p>
        </Notice>
      ) : null}
      {done ? (
        <Notice tone="ok">
          <p>{done}</p>
        </Notice>
      ) : null}

      <div className="flex flex-wrap items-start gap-[clamp(10px,1.4vw,16px)]">
        <div className="grid min-w-0 flex-[3_1_480px] gap-[clamp(10px,1.4vw,16px)]">
          <fieldset
            disabled={!mayChange || busy}
            className="m-0 grid min-w-0 gap-[clamp(10px,1.4vw,16px)] border-0 p-0"
          >
            <Card aria-label="The basics" className="p-4">
              <h2 className="mb-3 text-[17px] font-bold">The basics</h2>
              <div className="flex flex-wrap items-start gap-4">
                <div className="grid w-[148px] flex-none gap-2">
                  <span className="bg-soft text-mut flex size-[148px] items-center justify-center overflow-hidden rounded-md">
                    {photoUrl ? (
                      // biome-ignore lint/performance/noImgElement: the photo's host is the backend's storage, which this app does not resize
                      <img
                        src={photoUrl}
                        alt={values.name || "The item as it looks now"}
                        width={148}
                        height={148}
                        decoding="async"
                        className="size-full object-cover"
                      />
                    ) : (
                      <ImageIcon aria-hidden="true" className="size-7" />
                    )}
                  </span>
                  <input
                    ref={picker}
                    type="file"
                    accept={pictureAccept}
                    className="sr-only"
                    aria-label="Photo file"
                    tabIndex={-1}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      void pick(file);
                    }}
                  />
                  <Button
                    small
                    busy={photoBusy}
                    disabled={noStorage}
                    onClick={() => picker.current?.click()}
                  >
                    <CameraIcon aria-hidden="true" className="size-4" />
                    {photoBusy
                      ? "Sending…"
                      : photoUrl
                        ? "Change photo"
                        : "Add a photo"}
                  </Button>
                  {waiting && !id ? (
                    <p className="text-mut text-[13px]">
                      Sent when the item is saved.
                    </p>
                  ) : null}
                </div>
                <div className="grid min-w-0 flex-[1_1_260px] gap-3">
                  {photoProblem ? (
                    <Notice title="The photo was not saved">
                      <p>{photoProblem}</p>
                    </Notice>
                  ) : null}
                  <Field label="Name" error={errors.name}>
                    {(props) => (
                      <Input
                        {...props}
                        value={values.name}
                        maxLength={150}
                        autoComplete="off"
                        onChange={(event) => set({ name: event.target.value })}
                      />
                    )}
                  </Field>
                  <Field label="Description">
                    {(props) => (
                      <Textarea
                        {...props}
                        rows={2}
                        value={values.description}
                        maxLength={1000}
                        onChange={(event) =>
                          set({ description: event.target.value })
                        }
                      />
                    )}
                  </Field>
                  <div className="grid items-start gap-3 sm:grid-cols-2">
                    <Field label="Price" error={errors.price}>
                      {(props) => (
                        <Input
                          {...props}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={values.price}
                          onChange={(event) =>
                            set({ price: event.target.value })
                          }
                        />
                      )}
                    </Field>
                    <Field
                      label="Category"
                      error={errors.categoryId}
                      hint={
                        id
                          ? "An item stays in the category it was added to."
                          : undefined
                      }
                    >
                      {(props) =>
                        id ? (
                          <Input
                            {...props}
                            value={category?.name ?? ""}
                            disabled
                          />
                        ) : (
                          <Select
                            {...props}
                            value={values.categoryId}
                            onChange={(event) =>
                              set({ categoryId: event.target.value })
                            }
                          >
                            <option value="">Choose a category</option>
                            {choosable.map((one) => (
                              <option key={one.id} value={one.id}>
                                {one.name}
                              </option>
                            ))}
                          </Select>
                        )
                      }
                    </Field>
                  </div>
                  <div className="grid gap-1.5">
                    <label
                      htmlFor={`${tagList}-input`}
                      className="text-[13px] font-bold"
                    >
                      Labels
                    </label>
                    {values.tags.length > 0 ? (
                      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                        {values.tags.map((tag) => (
                          <li
                            key={tag}
                            className="bg-soft inline-flex items-center gap-1 rounded py-0.5 pr-0.5 pl-2 text-sm font-semibold"
                          >
                            {tag}
                            <button
                              type="button"
                              aria-label={`Remove the label ${tag}`}
                              className="inline-flex size-7 cursor-pointer items-center justify-center rounded border-0 bg-transparent p-0 text-inherit hover:bg-card"
                              onClick={() =>
                                set({
                                  tags: values.tags.filter(
                                    (one) => one !== tag,
                                  ),
                                })
                              }
                            >
                              <XIcon aria-hidden="true" className="size-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <div className="flex gap-2">
                      <Input
                        id={`${tagList}-input`}
                        list={tagList}
                        value={typedTag}
                        maxLength={maxTagLength}
                        autoComplete="off"
                        placeholder="Such as Vegan or Contains nuts"
                        disabled={values.tags.length >= maxTags}
                        onChange={(event) => setTypedTag(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter") return;
                          event.preventDefault();
                          putTag(typedTag);
                        }}
                      />
                      <Button
                        disabled={!typedTag.trim()}
                        onClick={() => putTag(typedTag)}
                      >
                        Add label
                      </Button>
                    </div>
                    <datalist id={tagList}>
                      {suggestions.map((tag) => (
                        <option key={tag} value={tag} />
                      ))}
                    </datalist>
                    {suggestions.length > 0 ? (
                      <p className="text-mut flex flex-wrap items-center gap-x-2 text-[13px]">
                        Already in use:
                        {suggestions.slice(0, 6).map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            className="cursor-pointer border-0 bg-transparent p-0 py-1 font-semibold text-inherit underline underline-offset-[3px]"
                            onClick={() => putTag(tag)}
                          >
                            {tag}
                          </button>
                        ))}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            </Card>

            <Card aria-label="Options guests choose" className="p-4">
              <h2 className="text-[17px] font-bold">Options guests choose</h2>
              <p className="text-mut mb-2 text-sm">
                Tick the option groups this item offers. A group changes
                everywhere it is used.{" "}
                <Link
                  href={`${back}${locationId ? "&" : "?"}view=groups`}
                  className="font-semibold underline underline-offset-[3px]"
                >
                  Manage option groups
                </Link>
              </p>
              {offered === undefined && !publicMenu.isPending ? (
                <Notice quiet tone="info">
                  <p>
                    The groups this item offers can only be read while guests
                    can see it on {location?.name ?? "this location"}'s menu.
                    They are left as they are.
                  </p>
                </Notice>
              ) : groups.length === 0 ? (
                <p className="text-mut text-sm">
                  There are no option groups for this part of the menu yet.
                </p>
              ) : (
                <ul className="m-0 grid list-none gap-0 p-0">
                  {groups.map((group) => (
                    <li
                      key={group.id}
                      className="border-line flex flex-wrap items-center justify-between gap-x-3 border-t"
                    >
                      <Check
                        label={<b>{group.name}</b>}
                        checked={chosenGroups.includes(group.id ?? "")}
                        onChange={(event) =>
                          setGroupIds(
                            event.target.checked
                              ? [...chosenGroups, group.id ?? ""]
                              : chosenGroups.filter((one) => one !== group.id),
                          )
                        }
                      />
                      <span className="text-mut text-[13px]">
                        {groupRule(group)} ·{" "}
                        {active(group.choices ?? [])
                          .map((choice) => choice.name)
                          .join(", ") || "no choices yet"}
                        {group.locationId ? "" : " · shared"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card aria-label="On kitchen tickets" className="grid gap-3 p-4">
              <div>
                <h2 className="text-[17px] font-bold">On kitchen tickets</h2>
                <p className="text-mut text-sm">
                  What it says itself wins over its category. Guests never see
                  it.
                </p>
              </div>
              <TicketLine
                name={values.name.trim() || "This item"}
                comment="Its comments"
                mark={{
                  kitchenIcon:
                    values.kitchenIcon ?? markOf(category).kitchenIcon,
                  kitchenColor:
                    values.kitchenColor ?? markOf(category).kitchenColor,
                  kitchenSlow:
                    values.kitchenSlow ?? markOf(category).kitchenSlow,
                }}
              />
              <MarkFields
                mark={values}
                follows
                none={`Same as ${category?.name ?? "its category"}`}
                onChange={set}
              />
            </Card>
          </fieldset>
          {item ? (
            <ItemStock
              item={item}
              locations={locations}
              currency={currency}
              mayChange={mayChange}
              onChanged={setCurrent}
            />
          ) : null}
        </div>

        <aside
          aria-label="Preview"
          className="grid min-w-0 flex-[2_1_300px] gap-[clamp(10px,1.4vw,16px)]"
        >
          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-bold">How guests see it</h2>
              <Chip>On your site</Chip>
            </div>
            <iframe
              ref={frame}
              src="/preview/dish"
              title="The item as guests see it"
              className="border-line block h-[190px] w-full rounded-md border"
              onLoad={() => sendPreview.current()}
            />
            <p className="text-mut mt-2 text-[13px]">
              This is a preview. Colours and type follow your site’s design.
            </p>
          </Card>
          {item && mayChange ? (
            <Card className="p-4">
              <h2 className="text-[17px] font-bold">Remove from the menu</h2>
              <p className="text-mut mb-3 text-sm">
                An archived item can be brought back from the menu’s Archived
                list. Past orders keep it.
              </p>
              <Button variant="danger" onClick={() => setArchiving(true)}>
                Archive this item
              </Button>
            </Card>
          ) : null}
        </aside>
      </div>

      <ConfirmDialog
        open={archiving}
        title={`Archive ${item?.name ?? "this item"}?`}
        action="Archive item"
        busyAction="Archiving…"
        busy={busy}
        onClose={() => {
          setArchiving(false);
          setArchiveProblem(undefined);
        }}
        onConfirm={async () => {
          if (!item) return;
          setBusy(true);
          setArchiveProblem(undefined);
          try {
            await archiveMenuItem(item.id ?? "", ifMatch(versionTag(item)));
            await refresh();
            router.push(back);
          } catch (error) {
            setArchiveProblem(menuProblem(error));
            setCurrent(undefined);
            await refresh();
          } finally {
            setBusy(false);
          }
        }}
        fields={
          archiveProblem ? (
            <Notice title="Not archived">
              <p>{archiveProblem}</p>
            </Notice>
          ) : undefined
        }
      >
        <p>
          Guests stop seeing <b>{item?.name}</b> straight away, for{" "}
          <b>{reach}</b>.{dirty ? " Changes you have not saved are lost." : ""}
        </p>
      </ConfirmDialog>
    </PageMain>
  );
}

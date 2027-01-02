"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type HTMLInputTypeAttribute, useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  createAutomaticDiscount,
  updateAutomaticDiscount,
  useGetAutomaticDiscount,
} from "@/api/generated/endpoints/automatic-discount-controller/automatic-discount-controller";
import type { AutomaticDiscountResponse } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { EditConflict } from "@/components/admin/edit-conflict";
import { Check, Field, Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { Pick } from "@/components/admin/pick";
import { versionTag } from "../menu/menu-rules";
import { isEditConflict } from "../problems";
import { days } from "../rewards/campaign-rules";
import { useUnsavedChanges } from "../use-unsaved-changes";
import {
  checkDiscount,
  type DiscountErrors,
  type DiscountForm,
  dealWords,
  discountForm,
  discountKinds,
  discountProblem,
  emptyDiscount,
  whenWords,
  whereWords,
} from "./discount-rules";
import { DishPicker } from "./dish-picker";
import { usePromoSetting } from "./use-promo-setting";

/** The fields that are one line of text. */
type TextField = {
  [K in keyof DiscountForm]: DiscountForm[K] extends string ? K : never;
}[keyof DiscountForm];

/** One discount that comes off an order by itself. */
export function DiscountEditor({ discountId: id }: { discountId?: string }) {
  const setting = usePromoSetting();
  const { owner, signedIn, ready, words } = setting;
  const queries = useQueryClient();
  const router = useRouter();
  const read = useGetAutomaticDiscount(id ?? "", {
    query: { enabled: Boolean(id) && owner },
  });
  // What the last save returned, until a newer version is read.
  const [saved, setSaved] = useState<AutomaticDiscountResponse>();
  const loaded = read.data?.data;
  const discount =
    saved && (saved.version ?? 0) >= (loaded?.version ?? 0) ? saved : loaded;

  const [typed, setTyped] = useState<DiscountForm>();
  const start = discount ? discountForm(discount) : emptyDiscount;
  const form = typed ?? start;
  const dirty =
    typed !== undefined && JSON.stringify(typed) !== JSON.stringify(start);
  useUnsavedChanges(dirty);

  // What is missing shows from the first try to save until it is there.
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const change = (next: Partial<DiscountForm>) => {
    setTyped({ ...form, ...next });
    setDone(false);
  };
  const checked = checkDiscount(form);
  const errors: DiscountErrors = tried ? checked.errors : {};

  async function save() {
    setTried(true);
    setProblem(undefined);
    setDone(false);
    if (!checked.request) return;
    setBusy(true);
    try {
      const { data } =
        id && discount
          ? await updateAutomaticDiscount(
              id,
              checked.request,
              ifMatch(versionTag(discount)),
            )
          : await createAutomaticDiscount(checked.request);
      setTyped(undefined);
      setTried(false);
      setConflict(false);
      if (id) {
        setSaved(data);
        setDone(true);
      }
      await queries.invalidateQueries({
        predicate: ({ queryKey }) =>
          typeof queryKey[0] === "string" &&
          queryKey[0].startsWith("/api/v1/automatic-discounts"),
      });
      if (!id) router.replace("/admin/promos");
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      else setProblem(discountProblem(error));
    } finally {
      setBusy(false);
    }
  }

  const title = id
    ? (discount?.name ?? "Automatic discount")
    : "Create discount";
  if (signedIn && !owner)
    return (
      <PageMain>
        <PageHeader title="Automatic discount" />
        <Notice tone="info" title="Only an owner can edit discounts" />
      </PageMain>
    );
  if (id && read.error && !discount)
    return (
      <PageMain>
        <PageHeader title="Automatic discount" />
        <Notice tone="bad" title="This discount could not be loaded">
          <p>{discountProblem(read.error)}</p>
          <Button small className="mt-2" onClick={() => read.refetch()}>
            Try again
          </Button>
        </Notice>
      </PageMain>
    );

  const loading = !ready || (Boolean(id) && !discount);
  const bogo = form.kind === "BUY_X_GET_Y";
  const line = (
    field: TextField,
    label: string,
    more: {
      type?: HTMLInputTypeAttribute;
      placeholder?: string;
      hint?: string;
      maxLength?: number;
    } = {},
  ) => {
    const { hint, type = "text", ...rest } = more;
    return (
      <Field label={label} hint={hint} error={errors[field]}>
        {(props) => (
          <Input
            {...props}
            {...rest}
            type={type}
            inputMode={
              type === "text" && field !== "name" ? "decimal" : undefined
            }
            value={form[field]}
            onChange={(event) => change({ [field]: event.target.value })}
          />
        )}
      </Field>
    );
  };
  const amountOff = line("amountOff", "Discount amount", {
    placeholder: "5.00",
  });
  const percentOff = line("percentOff", "Discount percentage", {
    placeholder: "10",
  });
  const pair = "grid items-start gap-4 sm:grid-cols-2";

  return (
    <PageMain>
      <PageHeader title={title}>
        <Button
          disabled={!dirty || busy}
          onClick={() => {
            setTyped(undefined);
            setTried(false);
            setProblem(undefined);
          }}
        >
          Discard changes
        </Button>
        <Button
          variant="primary"
          busy={busy}
          disabled={loading}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save"}
        </Button>
      </PageHeader>
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link
          href="/admin/promos"
          className="font-semibold underline underline-offset-[3px]"
        >
          Loyalty and promos
        </Link>
        <span className="text-mut"> / {title}</span>
      </nav>
      {done ? (
        <Notice tone="ok">
          <p>Saved.</p>
        </Notice>
      ) : null}
      {problem ? (
        <Notice tone="bad" title="Not saved">
          <p>{problem}</p>
        </Notice>
      ) : null}
      {conflict ? (
        <EditConflict
          loading={read.isFetching}
          onLoadNewer={async () => {
            const newer = await read.refetch();
            setSaved(newer.data?.data);
            setConflict(false);
          }}
        />
      ) : null}
      {discount?.archivedAt ? (
        <Notice tone="warn" quiet title="This discount is off" />
      ) : null}

      <fieldset
        disabled={loading || busy}
        className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-[clamp(14px,1.8vw,20px)] border-0 p-0 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"
      >
        <div className="grid min-w-0 gap-[clamp(14px,1.8vw,20px)]">
          <Card aria-labelledby="discount-offer">
            <CardHead id="discount-offer" title="Discount" />
            <div className="grid gap-4 px-4 pb-4">
              {line("name", "Name", {
                placeholder: "Happy hour",
                maxLength: 60,
              })}
              <Pick
                label="Type"
                value={form.kind}
                onChange={(kind) => change({ kind })}
                options={discountKinds}
              />
              {bogo ? null : (
                <div className={pair}>
                  {form.kind === "PERCENT_OFF" ? percentOff : null}
                  {form.kind === "AMOUNT_OFF" ? amountOff : null}
                  {form.kind === "FREE_ITEM" ? (
                    <Field
                      label="Free item"
                      hint="Free once it is in the order."
                      error={errors.freeItemId}
                    >
                      {(props) => (
                        <Select
                          {...props}
                          value={form.freeItemId}
                          onChange={(event) =>
                            change({ freeItemId: event.target.value })
                          }
                        >
                          <option value="">
                            {setting.menuLoading
                              ? "Loading the menu…"
                              : "Choose an item"}
                          </option>
                          {setting.items.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>
                  ) : null}
                  {line("minimumSpend", "Minimum spend (optional)")}
                  {form.kind === "PERCENT_OFF"
                    ? line("maximumDiscount", "Maximum discount (optional)")
                    : null}
                </div>
              )}
              {form.kind === "PERCENT_OFF" || form.kind === "AMOUNT_OFF" ? (
                <Pick
                  label="Applies to"
                  value={form.wholeOrder ? "ORDER" : "ITEMS"}
                  onChange={(next) => change({ wholeOrder: next === "ORDER" })}
                  options={[
                    { value: "ORDER", label: "Whole order" },
                    { value: "ITEMS", label: "Chosen items" },
                  ]}
                />
              ) : null}
              {bogo ? (
                <div className={pair}>{line("buyQuantity", "Buy")}</div>
              ) : null}
              {bogo || (form.kind !== "FREE_ITEM" && !form.wholeOrder) ? (
                <DishPicker
                  label={bogo ? "Items to buy" : "Items"}
                  categories={setting.categories}
                  items={setting.items}
                  loading={setting.menuLoading}
                  itemIds={form.itemIds}
                  categoryIds={form.categoryIds}
                  onChange={change}
                  error={errors.itemIds}
                />
              ) : null}
              {bogo ? (
                <>
                  <div className={pair}>{line("getQuantity", "Get")}</div>
                  <Pick
                    label="Items to get"
                    value={form.sameItems ? "SAME" : "OTHER"}
                    onChange={(next) => change({ sameItems: next === "SAME" })}
                    options={[
                      { value: "SAME", label: "Same as bought" },
                      { value: "OTHER", label: "Other items" },
                    ]}
                  />
                  {form.sameItems ? null : (
                    <DishPicker
                      label="Other items"
                      categories={setting.categories}
                      items={setting.items}
                      loading={setting.menuLoading}
                      itemIds={form.getItemIds}
                      categoryIds={form.getCategoryIds}
                      onChange={({ itemIds, categoryIds }) =>
                        change({
                          getItemIds: itemIds,
                          getCategoryIds: categoryIds,
                        })
                      }
                      error={errors.getItemIds}
                    />
                  )}
                  <Pick
                    label="Price"
                    value={form.deal}
                    onChange={(deal) =>
                      change({
                        deal,
                        ...(form.percentOff === "100"
                          ? { percentOff: "" }
                          : {}),
                      })
                    }
                    options={[
                      { value: "FREE", label: "Free" },
                      { value: "PERCENT", label: "Percent off" },
                      { value: "AMOUNT", label: "Amount off" },
                    ]}
                  />
                  <div className={pair}>
                    {form.deal === "PERCENT" ? percentOff : null}
                    {form.deal === "AMOUNT" ? amountOff : null}
                    {line("maxPerOrder", "Limit per order (optional)")}
                  </div>
                </>
              ) : null}
            </div>
          </Card>

          <Card aria-labelledby="discount-when">
            <CardHead id="discount-when" title="When" />
            <div className="grid gap-4 px-4 pb-4">
              <fieldset className="m-0 min-w-0 border-0 p-0">
                <legend className="p-0 text-[13px] font-bold">Days</legend>
                <div className="flex flex-wrap gap-x-5">
                  {days.map(({ value, short }) => {
                    const every = form.days.length === 0;
                    return (
                      <Check
                        key={value}
                        label={short}
                        checked={every || form.days.includes(value)}
                        onChange={(event) => {
                          const on = new Set(
                            every ? days.map((day) => day.value) : form.days,
                          );
                          if (event.target.checked) on.add(value);
                          else on.delete(value);
                          change({
                            days:
                              on.size === days.length
                                ? []
                                : days
                                    .map((day) => day.value)
                                    .filter((day) => on.has(day)),
                          });
                        }}
                      />
                    );
                  })}
                </div>
              </fieldset>
              <Pick
                label="Hours"
                value={form.allDay ? "ALL" : "SOME"}
                onChange={(next) => change({ allDay: next === "ALL" })}
                options={[
                  { value: "ALL", label: "All day" },
                  { value: "SOME", label: "Set hours" },
                ]}
              />
              {form.allDay ? null : (
                <div className={pair}>
                  {line("startsAt", "From", { type: "time" })}
                  {line("endsAt", "To", { type: "time" })}
                </div>
              )}
              <div className={pair}>
                {line("startsOn", "First day (optional)", { type: "date" })}
                {line("endsOn", "Last day (optional)", { type: "date" })}
              </div>
            </div>
          </Card>

          <Card aria-labelledby="discount-where">
            <CardHead id="discount-where" title="Where" />
            <div className="grid gap-3 px-4 pb-4">
              <div>
                <div className="flex flex-wrap gap-x-6">
                  <Check
                    label="Website and app"
                    checked={form.onWebsite}
                    onChange={(event) =>
                      change({ onWebsite: event.target.checked })
                    }
                  />
                  <Check
                    label="POS"
                    checked={form.onTill}
                    onChange={(event) =>
                      change({ onTill: event.target.checked })
                    }
                  />
                </div>
                {errors.onTill ? (
                  <p
                    role="alert"
                    className="text-badtx text-[13px] font-semibold"
                  >
                    {errors.onTill}
                  </p>
                ) : null}
              </div>
              {setting.locations.length > 1 ? (
                <fieldset className="m-0 min-w-0 border-0 p-0">
                  <legend className="p-0 text-[13px] font-bold">
                    Locations
                  </legend>
                  <div className="flex flex-wrap gap-x-6">
                    <Check
                      label="All locations"
                      checked={form.locationIds.length === 0}
                      onChange={() => change({ locationIds: [] })}
                    />
                    {setting.locations.map(({ id: place = "", name }) => (
                      <Check
                        key={place}
                        label={name}
                        checked={form.locationIds.includes(place)}
                        onChange={(event) =>
                          change({
                            locationIds: event.target.checked
                              ? [...form.locationIds, place]
                              : form.locationIds.filter(
                                  (other) => other !== place,
                                ),
                          })
                        }
                      />
                    ))}
                  </div>
                </fieldset>
              ) : null}
            </div>
          </Card>
        </div>

        {checked.request ? (
          <Card
            aria-labelledby="discount-summary"
            className="lg:sticky lg:top-4"
          >
            <CardHead id="discount-summary" title="Summary" />
            <div
              className="grid gap-1 px-4 pb-4 text-[15px]"
              data-testid="discount-summary"
            >
              <p className="font-bold">{dealWords(checked.request, words)}</p>
              <p>{whenWords(checked.request)}</p>
              {whereWords(checked.request, words).map((part) => (
                <p key={part}>{part}</p>
              ))}
            </div>
          </Card>
        ) : null}
      </fieldset>
    </PageMain>
  );
}

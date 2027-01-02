"use client";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ifMatch } from "@/api/etag";
import {
  createCoupon,
  updateCoupon,
  useGetCoupon,
} from "@/api/generated/endpoints/coupon-controller/coupon-controller";
import {
  exportCouponUses,
  listCouponUses,
  useGetCouponStats,
} from "@/api/generated/endpoints/coupon-report-controller/coupon-report-controller";
import type { CouponResponse, UseResponse } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { type Column, DataTable } from "@/components/admin/data-table";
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
import { Pick } from "@/components/admin/pick";
import { StatBand } from "@/components/admin/stat-band";
import { formatMoney } from "@/lib/money";
import { versionTag } from "../menu/menu-rules";
import { isEditConflict } from "../problems";
import { useUnsavedChanges } from "../use-unsaved-changes";
import {
  type CodeStats,
  checkForm,
  codeStats,
  discountWords,
  emptyForm,
  exportWords,
  type FormErrors,
  formOf,
  kinds,
  type PromoForm,
  promoProblem,
  sentence,
  useStatusWords,
} from "./promo-rules";
import { usePromoSetting } from "./use-promo-setting";

const toggled = (list: string[], id: string, on: boolean) =>
  on ? [...new Set([...list, id])] : list.filter((entry) => entry !== id);

/** One promo code: its offer, its limits and, once saved, its uses. */
export function PromoEditor({ codeId }: { codeId?: string }) {
  const setting = usePromoSetting();
  const { owner, signedIn, ready, timeZone, clockOf, words } = setting;
  const queries = useQueryClient();

  const router = useRouter();
  const id = codeId;
  const read = useGetCoupon(id ?? "", {
    query: { enabled: Boolean(id) && owner },
  });
  // What the last save returned, until a newer version is read.
  const [saved, setSaved] = useState<CouponResponse>();
  const loaded = read.data?.data;
  const code =
    saved && (saved.version ?? 0) >= (loaded?.version ?? 0) ? saved : loaded;
  const justMade = useSearchParams().get("saved") === "1";

  const [typed, setTyped] = useState<PromoForm>();
  const [fresh] = useState(() => new Date());
  const start = code ? formOf(code, timeZone) : emptyForm(fresh, timeZone);
  const form = typed ?? start;
  const dirty =
    typed !== undefined && JSON.stringify(typed) !== JSON.stringify(start);
  useUnsavedChanges(dirty);

  const [errors, setErrors] = useState<FormErrors>({});
  const [problem, setProblem] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string>();

  const set = <K extends keyof PromoForm>(field: K, value: PromoForm[K]) => {
    setTyped({ ...form, [field]: value });
    setDone(undefined);
  };
  const checked = checkForm(form, timeZone);

  async function save() {
    setErrors(checked.errors);
    setProblem(undefined);
    setDone(undefined);
    if (!checked.request) return;
    setBusy(true);
    try {
      const { data } =
        id && code
          ? await updateCoupon(id, checked.request, ifMatch(versionTag(code)))
          : await createCoupon(checked.request);
      setTyped(undefined);
      setErrors({});
      setConflict(false);
      if (id) {
        setSaved(data);
        setDone("Saved.");
      }
      await queries.invalidateQueries({
        predicate: ({ queryKey }) =>
          typeof queryKey[0] === "string" &&
          queryKey[0].startsWith("/api/v1/coupons"),
      });
      // A new code goes to its own page, where its uses are. This page is
      // left empty for the next new code.
      if (!id) router.replace(`/admin/promos/codes/${data.id}?saved=1`);
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      else setProblem(promoProblem(error));
    } finally {
      setBusy(false);
    }
  }

  const title = id ? (code?.code ?? "Promo code") : "Create promo code";
  if (signedIn && !owner)
    return (
      <PageMain>
        <PageHeader title="Promo code" />
        <Notice tone="info" title="Only an owner can manage promo codes" />
      </PageMain>
    );
  if (id && read.error && !code)
    return (
      <PageMain>
        <PageHeader title="Promo code" />
        <Notice tone="bad" title="Promo code could not be loaded">
          <p>{promoProblem(read.error)}</p>
          <Button small className="mt-2" onClick={() => read.refetch()}>
            Try again
          </Button>
        </Notice>
      </PageMain>
    );

  const loading = !ready || (Boolean(id) && !code);
  const limited = form.itemIds.length + form.categoryIds.length;
  const clock = `Times are in ${clockOf ? `${clockOf}’s` : "the restaurant’s"} time zone.`;

  return (
    <PageMain>
      <PageHeader title={title}>
        <Button
          disabled={!dirty || busy}
          onClick={() => {
            setTyped(undefined);
            setErrors({});
            setProblem(undefined);
          }}
        >
          Discard
        </Button>
        <Button
          variant="primary"
          busy={busy}
          disabled={loading}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save code"}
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
      {done || (justMade && id && !dirty) ? (
        <Notice tone="ok">
          <p>{done ?? "Saved."}</p>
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
      {code?.archivedAt ? (
        <Notice tone="warn" quiet title="This code is off">
          <p>Turn it on from the Off list in Promo codes.</p>
        </Notice>
      ) : null}

      <fieldset
        disabled={loading || busy}
        className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-[clamp(14px,1.8vw,20px)] border-0 p-0 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"
      >
        <div className="grid min-w-0 gap-[clamp(14px,1.8vw,20px)]">
          <Card aria-labelledby="promo-offer">
            <CardHead id="promo-offer" title="Offer" />
            <div className="grid gap-4 px-4 pb-4">
              <Field label="Code" error={errors.code}>
                {(props) => (
                  <Input
                    {...props}
                    value={form.code}
                    maxLength={50}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono uppercase"
                    onChange={(event) =>
                      set("code", event.target.value.toUpperCase())
                    }
                  />
                )}
              </Field>
              <Pick
                label="Discount type"
                value={form.kind}
                onChange={(next) => set("kind", next)}
                options={kinds.map(({ value, label }) => ({ value, label }))}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                {form.kind === "PERCENTAGE" ? (
                  <Field label="Discount percentage" error={errors.percentOff}>
                    {(props) => (
                      <Input
                        {...props}
                        inputMode="decimal"
                        placeholder="10"
                        value={form.percentOff}
                        onChange={(event) =>
                          set("percentOff", event.target.value)
                        }
                      />
                    )}
                  </Field>
                ) : null}
                {form.kind === "FIXED_AMOUNT" ||
                form.kind === "SPEND_X_GET_Y" ? (
                  <Field label="Discount amount" error={errors.amountOff}>
                    {(props) => (
                      <Input
                        {...props}
                        inputMode="decimal"
                        placeholder="5.00"
                        value={form.amountOff}
                        onChange={(event) =>
                          set("amountOff", event.target.value)
                        }
                      />
                    )}
                  </Field>
                ) : null}
                {form.kind === "SPEND_X_GET_Y" ? (
                  <Field label="Minimum spend" error={errors.minimumSpend}>
                    {(props) => (
                      <Input
                        {...props}
                        inputMode="decimal"
                        placeholder="30.00"
                        value={form.minimumSpend}
                        onChange={(event) =>
                          set("minimumSpend", event.target.value)
                        }
                      />
                    )}
                  </Field>
                ) : null}
                {form.kind === "FREE_ITEM" ? (
                  <Field
                    label="Menu item"
                    hint="Guests must add it to their order."
                    error={errors.freeItemId}
                  >
                    {(props) => (
                      <Select
                        {...props}
                        value={form.freeItemId}
                        onChange={(event) =>
                          set("freeItemId", event.target.value)
                        }
                      >
                        <option value="">
                          {setting.menuLoading ? "Loading…" : "Choose an item"}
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
                {form.kind === "PERCENTAGE" || form.kind === "FREE_ITEM" ? (
                  <Field
                    label="Maximum discount"
                    hint="Leave blank for no limit."
                    error={errors.maximumDiscount}
                  >
                    {(props) => (
                      <Input
                        {...props}
                        inputMode="decimal"
                        value={form.maximumDiscount}
                        onChange={(event) =>
                          set("maximumDiscount", event.target.value)
                        }
                      />
                    )}
                  </Field>
                ) : null}
              </div>
              <Field label="Staff note" error={errors.description}>
                {(props) => (
                  <Textarea
                    {...props}
                    rows={2}
                    maxLength={500}
                    value={form.description}
                    onChange={(event) => set("description", event.target.value)}
                  />
                )}
              </Field>
            </div>
          </Card>

          <Card aria-labelledby="promo-limits">
            <CardHead id="promo-limits" title="Limits" sub={clock} />
            <div className="grid gap-4 px-4 pb-4 sm:grid-cols-2">
              <Field label="Start date" error={errors.startDate}>
                {(props) => (
                  <Input
                    {...props}
                    type="date"
                    value={form.startDate}
                    onChange={(event) => set("startDate", event.target.value)}
                  />
                )}
              </Field>
              <Field label="Start time">
                {(props) => (
                  <Input
                    {...props}
                    type="time"
                    value={form.startTime}
                    onChange={(event) => set("startTime", event.target.value)}
                  />
                )}
              </Field>
              <Field
                label="End date"
                hint="Leave blank for no end date."
                error={errors.endDate}
              >
                {(props) => (
                  <Input
                    {...props}
                    type="date"
                    value={form.endDate}
                    onChange={(event) => set("endDate", event.target.value)}
                  />
                )}
              </Field>
              <Field label="End time">
                {(props) => (
                  <Input
                    {...props}
                    type="time"
                    value={form.endTime}
                    disabled={!form.endDate}
                    onChange={(event) => set("endTime", event.target.value)}
                  />
                )}
              </Field>
              <Field
                label="Minimum order"
                hint="Subtotal. Leave blank for no minimum."
                error={errors.minimumOrder}
              >
                {(props) => (
                  <Input
                    {...props}
                    inputMode="decimal"
                    value={form.minimumOrder}
                    onChange={(event) =>
                      set("minimumOrder", event.target.value)
                    }
                  />
                )}
              </Field>
              <Field
                label="Total uses"
                hint="Leave blank for no limit."
                error={errors.maxUses}
              >
                {(props) => (
                  <Input
                    {...props}
                    inputMode="numeric"
                    value={form.maxUses}
                    onChange={(event) => set("maxUses", event.target.value)}
                  />
                )}
              </Field>
              <Field
                label="Uses per guest"
                hint="Leave blank for no limit."
                error={errors.maxUsesPerCustomer}
              >
                {(props) => (
                  <Input
                    {...props}
                    inputMode="numeric"
                    value={form.maxUsesPerCustomer}
                    onChange={(event) =>
                      set("maxUsesPerCustomer", event.target.value)
                    }
                  />
                )}
              </Field>
              <div className="grid content-start gap-1">
                <Check
                  label="First order only"
                  checked={form.firstOrderOnly}
                  onChange={(event) =>
                    set("firstOrderOnly", event.target.checked)
                  }
                />
                {form.firstOrderOnly || form.maxUsesPerCustomer.trim() ? (
                  <p className="text-mut text-[13px]">
                    Guests must sign in to use this code.
                  </p>
                ) : null}
              </div>
            </div>
          </Card>

          <Card aria-labelledby="promo-where">
            <CardHead
              id="promo-where"
              title="Applies to"
              sub="Leave unchecked for all locations and the whole order."
            />
            <div className="grid gap-4 px-4 pb-4">
              <fieldset className="m-0 min-w-0 border-0 p-0">
                <legend className="p-0 text-[13px] font-bold">Locations</legend>
                <div className="flex flex-wrap gap-x-6">
                  {setting.locations.map((location) => (
                    <Check
                      key={location.id}
                      label={location.name}
                      checked={form.locationIds.includes(location.id ?? "")}
                      onChange={(event) =>
                        set(
                          "locationIds",
                          toggled(
                            form.locationIds,
                            location.id ?? "",
                            event.target.checked,
                          ),
                        )
                      }
                    />
                  ))}
                </div>
              </fieldset>
              <details
                className="border-line border-t pt-2"
                open={limited > 0 ? true : undefined}
              >
                <summary className="min-h-11 cursor-pointer py-2.5 text-[15px] font-bold">
                  {form.kind === "FREE_ITEM"
                    ? "Order must include one of these"
                    : "Categories and items"}
                  <span className="text-mut font-normal">
                    {" "}
                    ({limited === 0 ? "none selected" : `${limited} selected`})
                  </span>
                </summary>
                {setting.menuLoading ? (
                  <p className="text-mut text-sm">Loading…</p>
                ) : (
                  <div className="grid gap-3">
                    {setting.categories.map((category) => (
                      <fieldset
                        key={category.id}
                        className="m-0 min-w-0 border-0 p-0"
                      >
                        <legend className="sr-only">{category.name}</legend>
                        <Check
                          className="font-bold"
                          label={`Everything in ${category.name}`}
                          checked={form.categoryIds.includes(category.id ?? "")}
                          onChange={(event) =>
                            set(
                              "categoryIds",
                              toggled(
                                form.categoryIds,
                                category.id ?? "",
                                event.target.checked,
                              ),
                            )
                          }
                        />
                        <div className="flex flex-wrap gap-x-6 pl-7">
                          {setting.items
                            .filter((item) => item.categoryId === category.id)
                            .map((item) => (
                              <Check
                                key={item.id}
                                label={item.name}
                                checked={form.itemIds.includes(item.id ?? "")}
                                onChange={(event) =>
                                  set(
                                    "itemIds",
                                    toggled(
                                      form.itemIds,
                                      item.id ?? "",
                                      event.target.checked,
                                    ),
                                  )
                                }
                              />
                            ))}
                        </div>
                      </fieldset>
                    ))}
                  </div>
                )}
              </details>
              {form.customerIds.length > 0 ? (
                <p className="text-mut text-sm">
                  Only for {form.customerIds.length} selected{" "}
                  {form.customerIds.length === 1 ? "guest" : "guests"}. This
                  can’t be changed here.
                </p>
              ) : null}
            </div>
          </Card>
        </div>

        <Card aria-labelledby="promo-sentence" className="lg:sticky lg:top-4">
          <CardHead id="promo-sentence" title="Summary" />
          <div className="grid gap-3 px-4 pb-4">
            {checked.request ? (
              <p className="text-[15px]" data-testid="promo-sentence">
                {sentence(checked.request.code, checked.request, words)}
              </p>
            ) : (
              <p className="text-mut text-sm">
                Enter a code and discount to see the summary.
              </p>
            )}
          </div>
        </Card>
      </fieldset>

      {id && code ? <CodeUses code={code} timeZone={timeZone} /> : null}
    </PageMain>
  );
}

/** A saved code's numbers, its uses newest first, and the export. */
function CodeUses({
  code,
  timeZone,
}: {
  code: CouponResponse;
  timeZone: string;
}) {
  const id = code.id ?? "";
  const stats: CodeStats | undefined = codeStats(
    useGetCouponStats(id).data?.data,
  );
  const uses = useInfiniteQuery({
    queryKey: [`/api/v1/coupons/${id}/uses`, "pages"],
    queryFn: ({ pageParam }) =>
      listCouponUses(id, {
        size: 50,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: "",
    getNextPageParam: (last) => last.data.next || undefined,
  });
  const rows = uses.data?.pages.flatMap((page) => page.data.content ?? []);
  const shortened = exportWords(stats);
  const [exporting, setExporting] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function download() {
    setExporting(true);
    setProblem(undefined);
    try {
      const { data } = await exportCouponUses(id);
      const file = new Blob([data as unknown as string], { type: "text/csv" });
      const address = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = address;
      link.download = `${(code.code ?? "code").toLowerCase()}-uses.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(address);
    } catch (error) {
      setProblem(promoProblem(error));
    } finally {
      setExporting(false);
    }
  }

  const when = new Intl.DateTimeFormat("en-US", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  });
  const columns: Column<UseResponse>[] = [
    {
      id: "usedAt",
      header: "Date",
      cell: (use) => (use.usedAt ? when.format(new Date(use.usedAt)) : ""),
    },
    {
      id: "order",
      header: "Order",
      cell: (use) => (
        <Link
          href={`/admin/orders/${use.orderId}`}
          className="font-semibold underline underline-offset-[3px]"
        >
          View order
        </Link>
      ),
    },
    {
      id: "guest",
      header: "Guest",
      cell: (use) => (use.customerId ? "Signed in" : "Guest checkout"),
    },
    {
      id: "status",
      header: "Status",
      cell: (use) => (
        <Chip
          tone={
            use.status === "USED"
              ? "ok"
              : use.status === "RESERVED"
                ? "warn"
                : "plain"
          }
        >
          {use.status ? useStatusWords[use.status] : ""}
        </Chip>
      ),
    },
    {
      id: "discount",
      header: "Discount",
      numeric: true,
      cell: (use) =>
        use.discount?.currency
          ? formatMoney({
              amount: String(use.discount.amount ?? ""),
              currency: use.discount.currency,
            })
          : "",
    },
  ];

  return (
    <Card aria-labelledby="uses" className="scroll-mt-4">
      <CardHead id="uses" title="Uses">
        <Button small busy={exporting} onClick={() => void download()}>
          {exporting ? "Preparing…" : "Export CSV"}
        </Button>
      </CardHead>
      <div className="grid gap-3 px-4 pb-3">
        {shortened ? <p className="text-mut text-[13px]">{shortened}</p> : null}
        {problem ? (
          <Notice tone="bad" title="Export failed">
            <p>{problem}</p>
          </Notice>
        ) : null}
        {stats ? (
          <StatBand
            label={`Uses of ${code.code}`}
            stats={[
              {
                label: "Paid orders",
                value: stats.used.toLocaleString("en-US"),
              },
              {
                label: "Awaiting payment",
                value: stats.held.toLocaleString("en-US"),
              },
              {
                label: "Canceled or unpaid",
                value: stats.released.toLocaleString("en-US"),
              },
              {
                label: "Discounts given",
                value: discountWords(stats),
                note: "On paid orders",
              },
            ]}
          />
        ) : null}
      </div>
      <DataTable
        label={`Uses of ${code.code}`}
        columns={columns}
        rows={rows}
        rowKey={(use, index) => `${use.orderId}-${index}`}
        loading={uses.isPending}
        error={uses.error ?? undefined}
        onRetry={() => uses.refetch()}
        empty="No uses yet."
      />
      {uses.hasNextPage ? (
        <div className="border-line border-t px-4 py-2">
          <Button
            small
            busy={uses.isFetchingNextPage}
            onClick={() => void uses.fetchNextPage()}
          >
            Show more
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

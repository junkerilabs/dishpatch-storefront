"use client";

import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { DownloadIcon, MailIcon, MapPinIcon, PhoneIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  exportCustomers,
  useGetCustomer,
  useListCustomers,
} from "@/api/generated/endpoints/customer-controller/customer-controller";
import {
  changeUserStatus,
  useGetUser,
} from "@/api/generated/endpoints/user-management-controller/user-management-controller";
import type { CustomerResponse } from "@/api/generated/model";
import { useSession } from "@/api/session";
import { Button, linkClass } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { type Column, DataTable } from "@/components/admin/data-table";
import { SearchBox } from "@/components/admin/filters";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { formatMoney } from "@/lib/money";
import {
  adminHref,
  useMyLocations,
  useScreenLocation,
  useWorksHere,
} from "../locations";
import { atLeast } from "../permissions";
import { useListParams } from "../use-list-params";
import {
  customerProblem,
  dayWords,
  exportRows,
  guestIdOf,
  headline,
  initials,
  managerNote,
  orderWords,
  segmentOf,
  segments,
  sinceWords,
  sortOf,
  standing,
} from "./customer-rules";

const pageSize = 25;
const sortable = ["LAST_ORDER", "SPENT", "ORDERS"] as const;

function Initials({ name, chosen }: { name?: string; chosen?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "bg-soft inline-flex size-9 flex-none items-center justify-center rounded-full text-[13px] font-bold",
        chosen && "bg-ink text-paper",
      )}
    >
      {initials(name)}
    </span>
  );
}

function Standing({ customer }: { customer: CustomerResponse }) {
  const { words, kind } = standing(customer);
  return (
    <Chip
      tone={kind === "tier" ? "warn" : kind === "member" ? "info" : "plain"}
    >
      {words}
    </Chip>
  );
}

/** Everyone who has ordered, in the server's groups, and one guest's panel. */
export function CustomersScreen() {
  const session = useSession();
  const profile = session.status === "signedIn" ? session.profile : undefined;
  const owner = atLeast(profile, "OWNER");
  const { locationId, location, ready } = useScreenLocation();
  const { locations } = useMyLocations(profile);
  const timeZone = (location ?? locations[0])?.timeZone ?? "UTC";
  const { params, href, go, replace } = useListParams({
    filters: ["segment", "guest"],
    sortable,
    defaultSort: "LAST_ORDER,desc",
  });
  const segment = segmentOf(params.filters.segment);
  const sort = sortOf(params.sort);
  const chosenId = guestIdOf(params.filters.guest);
  const filter = {
    ...(segment === "ALL" ? {} : { segment }),
    ...(params.q ? { search: params.q } : {}),
    ...(locationId ? { locationId } : {}),
    sort,
  };

  const list = useListCustomers(
    { ...filter, page: params.page - 1, size: pageSize },
    { query: { enabled: ready, placeholderData: (before) => before } },
  );
  const data = list.data?.data;
  const rows = data?.customers;
  const currency = data?.currency;
  const counts = data?.counts;
  const money = (amount: string | undefined) =>
    amount === undefined
      ? ""
      : currency
        ? formatMoney({ amount, currency })
        : amount;
  const [now] = useState(() => new Date());

  const [exporting, setExporting] = useState(false);
  const [exportProblem, setExportProblem] = useState<string>();
  async function download() {
    setExporting(true);
    setExportProblem(undefined);
    try {
      const { data: file } = await exportCustomers(filter);
      const address = URL.createObjectURL(
        new Blob([(file as unknown as string) ?? ""], { type: "text/csv" }),
      );
      const link = document.createElement("a");
      link.href = address;
      link.download = "customers.csv";
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(address);
    } catch (error) {
      setExportProblem(customerProblem(error));
    } finally {
      setExporting(false);
    }
  }

  const group = segments.find(({ value }) => value === segment);
  // The server gives each group's size, so the whole list's length is known
  // unless a search narrows it.
  const total = params.q ? undefined : counts?.[group?.count ?? "all"];
  const first = (params.page - 1) * pageSize + 1;
  const last = first + (rows?.length ?? 0) - 1;
  const more =
    total === undefined ? rows?.length === pageSize : last < (total ?? 0);

  const columns: Column<CustomerResponse>[] = [
    {
      id: "guest",
      header: "Guest",
      cell: (customer) => (
        <span className="flex min-w-0 items-center gap-3">
          <Initials name={customer.name} chosen={customer.id === chosenId} />
          <span className="min-w-0">
            <Link
              href={href({
                page: params.page,
                filters: { guest: customer.id ?? "" },
              })}
              scroll={false}
              aria-current={customer.id === chosenId ? "true" : undefined}
              className="block font-bold underline-offset-[3px] hover:underline"
            >
              {customer.name || "No name given"}
            </Link>
            <span className="text-mut block truncate text-[13px]">
              {customer.userId
                ? customer.email
                : `${customer.email ?? ""} (no account)`.trim()}
            </span>
          </span>
        </span>
      ),
    },
    {
      id: "ORDERS",
      header: "Orders",
      numeric: true,
      sortable: true,
      cell: (customer) => (customer.orders ?? 0).toLocaleString("en-US"),
    },
    {
      id: "SPENT",
      header: "Spent",
      numeric: true,
      sortable: true,
      cell: (customer) => money(customer.spent),
    },
    {
      id: "LAST_ORDER",
      header: "Last order",
      sortable: true,
      cell: (customer) => dayWords(customer.lastOrderAt, now, timeZone),
    },
    {
      id: "points",
      header: "Points",
      numeric: true,
      cell: (customer) =>
        customer.loyalty
          ? (customer.loyalty.points ?? 0).toLocaleString("en-US")
          : "—",
    },
    {
      id: "tier",
      header: "Tier",
      cell: (customer) => <Standing customer={customer} />,
    },
  ];

  return (
    <PageMain>
      <PageHeader title="Customers" sub={headline(counts?.all)}>
        {owner ? (
          <Button busy={exporting} onClick={() => void download()}>
            <DownloadIcon aria-hidden="true" className="size-[18px]" />
            {exporting ? "Preparing…" : "Export"}
          </Button>
        ) : null}
      </PageHeader>
      {owner ? (
        <p className="text-mut -mt-2 text-[13px]">
          Export downloads the guests in this view as a CSV file, at most{" "}
          {exportRows.toLocaleString("en-US")} rows. Each export is recorded in
          the activity log with who made it.
        </p>
      ) : session.status === "signedIn" ? (
        <Notice tone="info" quiet>
          <p>{managerNote} Only an owner can export guests.</p>
        </Notice>
      ) : null}
      {exportProblem ? (
        <Notice tone="bad" title="The export did not work">
          <p>{exportProblem}</p>
        </Notice>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {/* biome-ignore lint/a11y/useSemanticElements: the links are laid out in a row with the search box */}
        <div role="group" aria-label="Guests" className="flex flex-wrap gap-2">
          {segments.map(({ value, label, count }) => (
            <Link
              key={value}
              href={href({
                filters: { segment: value === "ALL" ? "" : value, guest: "" },
              })}
              aria-current={value === segment ? "true" : undefined}
              className={cn(
                "bg-card border-line inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-bold whitespace-nowrap",
                value === segment && "bg-ink border-ink text-paper",
              )}
            >
              {label}
              {counts?.[count] !== undefined ? (
                <span className="font-normal tabular-nums">
                  {(counts[count] ?? 0).toLocaleString("en-US")}
                </span>
              ) : null}
            </Link>
          ))}
        </div>
        <SearchBox
          label="Search guests"
          placeholder={
            owner ? "Name, email or phone" : "Name, whole email or full phone"
          }
          value={params.q}
          onSearch={(q) => replace({ q, filters: { guest: "" } })}
        />
      </div>

      <div
        className={cn(
          "grid grid-cols-[minmax(0,1fr)] items-start gap-[clamp(14px,1.8vw,20px)]",
          chosenId && "lg:grid-cols-[minmax(0,1.75fr)_minmax(300px,1fr)]",
        )}
      >
        <Card className="min-w-0">
          <DataTable
            label="Guests"
            columns={columns}
            rows={rows}
            rowKey={(customer, index) => customer.id ?? String(index)}
            sort={`${sort},desc`}
            onSort={(property) => go({ sort: `${property},desc` })}
            loading={list.isPending}
            error={list.error ?? undefined}
            onRetry={() => list.refetch()}
            rowClassName={(customer) =>
              customer.id === chosenId ? "bg-soft" : undefined
            }
            empty={
              params.q
                ? owner
                  ? "No guest matches that search."
                  : "No guest matches. Search by a whole email or a full phone number."
                : (group?.none ?? "No guests.")
            }
          />
          {rows && rows.length > 0 ? (
            <nav
              aria-label="Pages of guests"
              className="border-line flex items-center justify-between gap-3 border-t px-4 py-1.5"
            >
              <span className="text-mut text-sm">
                Showing {first.toLocaleString("en-US")}–
                {last.toLocaleString("en-US")}
                {total !== undefined
                  ? ` of ${total.toLocaleString("en-US")}`
                  : ""}
              </span>
              <span className="flex gap-4">
                {params.page > 1 ? (
                  <Link
                    href={href({ page: params.page - 1 })}
                    className={linkClass}
                  >
                    Previous page
                  </Link>
                ) : null}
                {more ? (
                  <Link
                    href={href({ page: params.page + 1 })}
                    className={linkClass}
                  >
                    Next page
                  </Link>
                ) : null}
              </span>
            </nav>
          ) : null}
        </Card>
        {chosenId ? (
          <GuestPanel
            key={chosenId}
            customerId={chosenId}
            owner={owner}
            timeZone={timeZone}
            now={now}
            locationId={locationId}
            closeHref={href({ page: params.page, filters: { guest: "" } })}
          />
        ) : null}
      </div>
    </PageMain>
  );
}

/** One guest: how to reach them, what they order, and their account. */
function GuestPanel({
  customerId,
  owner,
  timeZone,
  now,
  locationId,
  closeHref,
}: {
  customerId: string;
  owner: boolean;
  timeZone: string;
  now: Date;
  locationId: string | undefined;
  closeHref: string;
}) {
  const here = useWorksHere();
  const read = useGetCustomer(customerId);
  const detail = read.data?.data;
  const customer = detail?.customer;
  const currency = detail?.currency;
  const money = (amount: string | undefined) =>
    amount === undefined
      ? ""
      : currency
        ? formatMoney({ amount, currency })
        : amount;
  // The panel opens from a row: bring it into view and say whose it is.
  const heading = useRef<HTMLHeadingElement>(null);
  const shownFor = customer?.id;
  useEffect(() => {
    if (shownFor) heading.current?.focus({ preventScroll: false });
  }, [shownFor]);

  if (read.error)
    return (
      <Card className="order-first p-4 lg:order-none">
        <Notice tone="bad" title="This guest could not be shown">
          <p>{customerProblem(read.error)}</p>
        </Notice>
        <Link href={closeHref} scroll={false} className={linkClass}>
          Close
        </Link>
      </Card>
    );
  if (!customer)
    return (
      <Card className="order-first p-4 lg:order-none">
        <p className="text-mut text-sm">Loading this guest…</p>
      </Card>
    );

  const address = detail?.address;
  const addressLine = address
    ? [address.line1, address.line2, address.city, address.region]
        .filter(Boolean)
        .join(", ")
    : "";
  return (
    <Card
      aria-labelledby="guest-name"
      className="order-first grid gap-4 p-4 lg:sticky lg:top-4 lg:order-none"
    >
      <div className="flex items-start gap-3">
        <Initials name={customer.name} chosen />
        <div className="min-w-0 flex-1">
          <h2
            id="guest-name"
            ref={heading}
            tabIndex={-1}
            className="text-lg leading-tight font-bold outline-none"
          >
            {customer.name || "No name given"}
          </h2>
          <p className="text-mut text-sm">
            {sinceWords(customer.firstOrderAt, timeZone)}
          </p>
        </div>
        <Standing customer={customer} />
      </div>
      <ul className="m-0 grid list-none gap-1.5 p-0 text-[15px]">
        {customer.phone ? (
          <li className="flex items-center gap-2.5">
            <PhoneIcon aria-hidden="true" className="size-4 flex-none" />
            <span className="sr-only">Phone: </span>
            {customer.phone}
          </li>
        ) : null}
        {customer.email ? (
          <li className="flex items-center gap-2.5">
            <MailIcon aria-hidden="true" className="size-4 flex-none" />
            <span className="sr-only">Email: </span>
            <span className="min-w-0 break-all">{customer.email}</span>
          </li>
        ) : null}
        {addressLine ? (
          <li className="flex items-center gap-2.5">
            <MapPinIcon aria-hidden="true" className="size-4 flex-none" />
            <span className="sr-only">Address: </span>
            {addressLine}
          </li>
        ) : null}
      </ul>
      {owner ? null : (
        <p className="text-mut text-[13px]">
          Partly hidden for managers; the address is not shown.
        </p>
      )}
      <dl className="m-0 grid grid-cols-3 gap-2">
        {[
          ["orders", (customer.orders ?? 0).toLocaleString("en-US")],
          ["average", money(detail?.averageOrder)],
          [
            "points",
            customer.loyalty
              ? (customer.loyalty.points ?? 0).toLocaleString("en-US")
              : "—",
          ],
        ].map(([label, value]) => (
          <div
            key={label}
            className="bg-soft flex flex-col-reverse rounded-md px-2 py-2.5 text-center"
          >
            <dt className="text-mut text-[13px]">{label}</dt>
            <dd className="m-0 text-lg font-extrabold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <section aria-labelledby="guest-favorites">
        <h3 id="guest-favorites" className="text-[15px] font-bold">
          Orders most
        </h3>
        {detail?.favorites?.length ? (
          <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-0.5 p-0 text-sm font-semibold">
            {detail.favorites.map((favorite) => (
              <li key={favorite.menuItemId ?? favorite.name}>
                {favorite.name}
                <span className="text-mut font-normal">
                  {" "}
                  × {favorite.ordered}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-mut text-sm">Nothing more than once yet.</p>
        )}
      </section>
      <section aria-labelledby="guest-orders">
        <h3 id="guest-orders" className="text-[15px] font-bold">
          Recent orders
        </h3>
        {detail?.recentOrders?.length ? (
          <ul className="divide-line m-0 list-none divide-y p-0">
            {detail.recentOrders.map((order) => (
              <li
                key={order.id}
                className="flex items-center justify-between gap-3 py-1"
              >
                <span className="min-w-0 text-sm">
                  <Link
                    href={adminHref(`/orders/${order.id}`, locationId)}
                    className={cn(linkClass, "mr-2.5")}
                  >
                    <span className="sr-only">Order </span>#{order.orderNumber}
                  </Link>
                  <span className="text-mut">
                    {orderWords(order, now, timeZone)}
                  </span>
                </span>
                <span className="font-bold tabular-nums">
                  {order.currency
                    ? formatMoney({
                        amount: order.total ?? "",
                        currency: order.currency,
                      })
                    : order.total}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-mut text-sm">No orders to show.</p>
        )}
      </section>
      {customer.userId && owner && here ? (
        <Account
          userId={customer.userId}
          name={customer.name ?? "this guest"}
        />
      ) : null}
      <Link href={closeHref} scroll={false} className={linkClass}>
        Close<span className="sr-only"> {customer.name}’s panel</span>
      </Link>
    </Card>
  );
}

/** A guest's account: disabling it, and undoing that. */
function Account({ userId, name }: { userId: string; name: string }) {
  const queries = useQueryClient();
  const read = useGetUser(userId);
  const status = read.data?.data.status;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>();
  const [said, setSaid] = useState<string>();

  async function change(to: "ACTIVE" | "DISABLED") {
    setBusy(true);
    setProblem(undefined);
    try {
      await changeUserStatus(userId, { status: to });
      await queries.invalidateQueries({
        predicate: ({ queryKey }) =>
          typeof queryKey[0] === "string" &&
          queryKey[0].startsWith("/api/v1/admin/users"),
      });
      setAsking(false);
      setSaid(
        to === "DISABLED"
          ? `${name}’s account is disabled. They cannot sign in.`
          : `${name}’s account is enabled again. They can sign in.`,
      );
    } catch (error) {
      setProblem(error);
    } finally {
      setBusy(false);
    }
  }

  if (!status) return null;
  const disabled = status === "DISABLED";
  return (
    <section aria-labelledby="guest-account" className="grid gap-2">
      <h3 id="guest-account" className="text-[15px] font-bold">
        Account
      </h3>
      {said ? (
        <Notice tone="ok">
          <p>{said}</p>
        </Notice>
      ) : null}
      {disabled ? (
        <>
          <p className="text-sm">
            This account is disabled: {name} cannot sign in. Their orders and
            points are kept.
          </p>
          {problem ? (
            <Notice tone="bad" title="The account was not enabled">
              <p>{customerProblem(problem)}</p>
            </Notice>
          ) : null}
          <div>
            <Button busy={busy} onClick={() => void change("ACTIVE")}>
              {busy ? "Enabling…" : "Enable the account again"}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-mut text-sm">
            {name} has an account and can sign in.
          </p>
          <div>
            <Button variant="danger" onClick={() => setAsking(true)}>
              Disable account
            </Button>
          </div>
        </>
      )}
      <ConfirmDialog
        open={asking}
        title={`Disable ${name}’s account?`}
        action="Disable account"
        busyAction="Disabling…"
        busy={busy}
        error={problem}
        errorTitle="The account was not disabled"
        onConfirm={() => void change("DISABLED")}
        onClose={() => {
          setAsking(false);
          setProblem(undefined);
        }}
      >
        <p>
          {name} will not be able to sign in. Their past orders and their points
          are kept, and nothing is deleted. You can enable the account again
          here at any time.
        </p>
      </ConfirmDialog>
    </section>
  );
}

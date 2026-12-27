"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  acknowledgeSurchargeGap,
  getGetOwnLocationFeePayerQueryKey,
  useGetOwnLocationFeePayer,
} from "@/api/generated/endpoints/location-fee-controller/location-fee-controller";
import { useGetAdminLocation } from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import type { OwnerFeeResponse } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card, CardHead } from "@/components/admin/card";
import { ScrollSideways } from "@/components/admin/data-table";
import { DetailList } from "@/components/admin/detail-list";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { platformName } from "@/lib/platform";
import { cardWords, feePayerWords, percent } from "./settings-rules";

const askPlatform = `Only ${platformName} changes this. Ask ${platformName} if it should be different.`;

/** The tax a location charges, with where it is changed. */
function Tax({ locationId }: { locationId: string }) {
  const place = useGetAdminLocation(locationId);
  if (place.isError)
    return (
      <ProblemNotice
        title="The tax rate could not be loaded"
        error={place.error}
        onRetry={() => void place.refetch()}
      />
    );
  const rate = percent(place.data?.data.taxRate);
  return (
    <Card>
      <CardHead title="Sales tax" />
      <DetailList
        rows={[
          ["Rate", place.isPending ? "Loading…" : (rate ?? "Not set")],
          [
            "Where to change it",
            "An owner sets the tax rate with the location’s details. It counts for orders placed after the change.",
          ],
        ]}
      />
    </Card>
  );
}

/** The surcharge on a $40.00 order by credit and by debit card, from the server. */
function Gap({
  fees,
  currency,
}: {
  fees: OwnerFeeResponse;
  currency: string | undefined;
}) {
  const money = (amount: string | undefined) =>
    amount === undefined ? "" : formatMoney({ amount, currency });
  const rows = fees.surchargeGap ?? [];
  if (rows.length === 0) return null;
  return (
    <ScrollSideways label="A $40.00 order, by card">
      <table className="dp-table" aria-label="A $40.00 order, by card">
        <thead>
          <tr>
            <th scope="col">Paid with</th>
            <th scope="col" className="num">
              Guest pays
            </th>
            <th scope="col" className="num">
              Surcharge
            </th>
            <th scope="col" className="num">
              Processing fee, about
            </th>
            <th scope="col" className="num">
              Restaurant keeps
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.card}>
              <td className="font-bold">{cardWords(row.card)}</td>
              <td className="num">{money(row.customerPays)}</td>
              <td className="num">
                {money(row.creditCardSurcharge)}
                {Number(row.creditCardSurcharge) > 0 &&
                percent(row.creditCardSurchargeRate)
                  ? ` (${percent(row.creditCardSurchargeRate)})`
                  : ""}
              </td>
              <td className="num">{money(row.estimatedProcessingFee)}</td>
              <td className="num">{money(row.restaurantKeeps)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollSideways>
  );
}

/** Who pays the fees at a location. An owner reads it; only Dishpatch changes it. */
function Fees({
  locationId,
  zone,
  currency,
}: {
  locationId: string;
  zone: string | undefined;
  currency: string | undefined;
}) {
  const fees = useGetOwnLocationFeePayer(locationId);
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();

  if (fees.isPending)
    return (
      <p role="status" className="text-mut">
        Loading the fees…
      </p>
    );
  if (fees.isError)
    return (
      <ProblemNotice
        title="The fees could not be loaded"
        error={fees.error}
        onRetry={() => void fees.refetch()}
      />
    );

  const data = fees.data.data;
  const set = feePayerWords(data.feePayer);
  const now = feePayerWords(data.effectiveFeePayer);
  const tiers = data.dishpatchFeeTiers?.tiers ?? [];
  const surcharge = data.surcharge;

  async function accept() {
    setBusy(true);
    setFailure(undefined);
    try {
      queries.setQueryData(
        getGetOwnLocationFeePayerQueryKey(locationId),
        await acknowledgeSurchargeGap(locationId),
      );
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card>
        <CardHead title="Who pays the fees" sub={askPlatform} />
        <div className="grid gap-2 px-4 pb-4">
          <p>
            <b>{set.title}.</b> {set.text}
          </p>
          {data.effectiveFeePayer &&
          data.effectiveFeePayer !== data.feePayer ? (
            <Notice tone="warn" quiet>
              <p>
                On orders placed now: <b>{now.title.toLowerCase()}</b>. A credit
                card surcharge is not allowed where this location is, so it is
                left off.
              </p>
            </Notice>
          ) : null}
        </div>
      </Card>

      <Card>
        <CardHead
          title={`The ${platformName} fee`}
          sub={
            data.dishpatchFeeTiers?.locationOwn
              ? `This location has its own fee, set by ${platformName}.`
              : "The standard fee, by the size of the order’s food total."
          }
        />
        {tiers.length === 0 ? (
          <p className="text-mut px-4 pb-4">No fee is set.</p>
        ) : (
          <table className="dp-table" aria-label={`The ${platformName} fee`}>
            <thead>
              <tr>
                <th scope="col">Food total from</th>
                <th scope="col" className="num">
                  Fee per order
                </th>
              </tr>
            </thead>
            <tbody>
              {tiers.map((tier) => (
                <tr key={tier.foodSubtotalFrom}>
                  <td>
                    {formatMoney({
                      amount: tier.foodSubtotalFrom,
                      currency,
                    })}
                  </td>
                  <td className="num">
                    {formatMoney({ amount: tier.dishpatchFee, currency })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card>
        <CardHead
          title="Credit card surcharge notice"
          sub="What the surcharge option leaves the restaurant to pay."
        />
        <div className="grid gap-3 px-4 pb-4">
          {surcharge?.allowedHere === false ? (
            <Notice tone="info" quiet>
              <p>
                A credit card surcharge is not allowed where this location is,
                so this option cannot be used here.
              </p>
            </Notice>
          ) : (
            <>
              <p>
                With “guests pay a service fee and a credit card surcharge”, a
                guest paying by credit card pays a surcharge
                {percent(surcharge?.creditCardRate)
                  ? ` of ${percent(surcharge?.creditCardRate)}`
                  : ""}{" "}
                on the food total. It may not cover the whole card processing
                fee, and a debit or prepaid card is never surcharged, so the
                restaurant pays the processing fee on those in full.
              </p>
              <Gap fees={data} currency={currency} />
              {failure ? (
                <ProblemNotice title="Not accepted" error={failure} />
              ) : null}
              {surcharge?.acknowledgedAt ? (
                <Notice tone="ok" quiet>
                  <p>
                    Accepted on{" "}
                    {formatDate(surcharge.acknowledgedAt, zone, {
                      dateStyle: "long",
                    })}
                    . {platformName} can now set this option when you ask for
                    it.
                  </p>
                </Notice>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="dark" busy={busy} onClick={accept}>
                    {busy ? "Saving…" : "I have read this and accept it"}
                  </Button>
                  <span className="text-mut text-sm">
                    Accepting changes nothing by itself. {platformName} can set
                    the option only after you accept.
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </Card>
    </>
  );
}

/** Fees and tax for one location. A manager sees the tax; the fees are the owner's. */
export function FeesAndTax({
  locationId,
  owner,
}: {
  locationId: string;
  owner: boolean;
}) {
  // The location's own currency and time zone, for the money and the dates.
  const place = useGetAdminLocation(locationId).data?.data;
  return (
    <div className="grid max-w-3xl gap-4">
      {owner ? (
        <Fees
          locationId={locationId}
          zone={place?.timeZone}
          currency={place?.currency}
        />
      ) : (
        <Notice tone="info" quiet>
          <p>Only an owner sees who pays the fees.</p>
        </Notice>
      )}
      <Tax locationId={locationId} />
    </div>
  );
}

"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  blockGiftCard,
  emailGiftCardAgain,
  getGetGiftCardQueryKey,
  refundGiftCardPurchase,
  replaceGiftCard,
  useGetGiftCard,
} from "@/api/generated/endpoints/gift-card-office-controller/gift-card-office-controller";
import type {
  GiftCardMove,
  GiftCardResponse,
  ReplacedGiftCardResponse,
} from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { useSession } from "@/api/session";
import { Button, linkClass } from "@/components/admin/button";
import { Card, CardHead, Mono } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { CopyButton } from "@/components/admin/copy-button";
import { type Column, DataTable } from "@/components/admin/data-table";
import { Notice } from "@/components/admin/notice";
import { PageHeader, PageMain } from "@/components/admin/page-header";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { adminHref, useMyLocations, useScreenLocation } from "../locations";
import { refused, useSave } from "../menu/menu-dialogs";
import {
  giftCardProblem,
  goesBack,
  isCardId,
  moveWords,
  standing,
} from "./gift-card-rules";
import { NoSuchCard } from "./gift-cards-screen";

/** One card: what is left, all that happened to it, and what to do if it is lost. */
export function GiftCardPage({ cardId }: { cardId: string }) {
  const session = useSession();
  const { locationId } = useScreenLocation();
  const { locations } = useMyLocations(
    session.status === "signedIn" ? session.profile : undefined,
  );
  const queries = useQueryClient();
  const known = isCardId(cardId);
  const detail = useGetGiftCard(cardId, { query: { enabled: known } });
  const card = detail.data?.data.card;
  const [asking, setAsking] = useState<
    "block" | "replace" | "email" | "refund"
  >();
  const [replaced, setReplaced] = useState<ReplacedGiftCardResponse>();
  const close = () => setAsking(undefined);
  const block = useSave(close, giftCardProblem);
  const replace = useSave(close, giftCardProblem);
  const online = useSave(close, giftCardProblem);
  const [told, setTold] = useState<string>();
  const heading = useRef<HTMLDivElement>(null);
  const refresh = () =>
    Promise.all([
      queries.invalidateQueries({ queryKey: getGetGiftCardQueryKey(cardId) }),
      queries.invalidateQueries({ queryKey: ["/api/v1/gift-cards"] }),
    ]);

  const money = (amount: string | undefined) =>
    formatMoney({ amount, currency: card?.currency });
  const home = locations.find(({ id }) => id === card?.locationId);
  const zone = (home ?? locations[0])?.timeZone;
  const back = (
    <Link
      href={adminHref("/gift-cards", locationId)}
      className={`${linkClass} inline-flex items-center gap-1.5 justify-self-start`}
    >
      <ArrowLeftIcon aria-hidden="true" className="size-4" />
      Gift cards
    </Link>
  );
  if (
    !known ||
    (detail.error instanceof ApiProblem && detail.error.status === 404)
  )
    return (
      <PageMain>
        {back}
        <NoSuchCard />
      </PageMain>
    );
  if (!card)
    return (
      <PageMain>
        {back}
        {detail.error ? (
          <ProblemNotice
            title="The gift card could not be loaded"
            error={detail.error}
            onRetry={() => void detail.refetch()}
          />
        ) : (
          <p role="status" className="text-mut">
            Loading the gift card…
          </p>
        )}
      </PageMain>
    );

  const purchase = detail.data?.data.purchase;
  const sentTo = purchase?.recipientEmail ?? purchase?.buyerEmail;
  const returned = purchase ? goesBack(card, purchase) : "0.00";
  const { words, tone } = standing(card);
  const some = Number(card.balance) > 0;
  const columns: Column<GiftCardMove>[] = [
    {
      id: "what",
      header: "What happened",
      cell: (move) => (
        <div>
          <p className="font-bold">{moveWords(move)}</p>
          {move.orderId ? (
            <Link
              href={adminHref(`/orders/${move.orderId}`, locationId)}
              className={linkClass}
            >
              See the order
            </Link>
          ) : null}
        </div>
      ),
    },
    {
      id: "when",
      header: "When",
      cell: (move) =>
        formatDate(move.at, zone, {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }),
    },
    {
      id: "where",
      header: "Where",
      cell: (move) =>
        locations.find(({ id }) => id === move.locationId)?.name ?? "—",
    },
    {
      id: "amount",
      header: "Amount",
      numeric: true,
      cell: (move) => money(move.amount),
    },
    {
      id: "left",
      header: "Left after",
      numeric: true,
      cell: (move) => money(move.balance),
    },
  ];

  return (
    <PageMain>
      {back}
      <div ref={heading} tabIndex={-1} className="outline-none">
        <PageHeader
          title={`Gift card ending in ${card.lastFour}`}
          sub={[
            card.recipient ? `For ${card.recipient}` : "",
            `sold ${formatDate(card.soldAt, zone, { day: "numeric", month: "long", year: "numeric" })}`,
            home?.name ? `at ${home.name}` : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          {card.replacedBy ? null : (
            <>
              <Button onClick={() => setAsking("block")}>
                {card.blocked ? "Unblock it" : "Block it"}
              </Button>
              {some ? (
                <Button variant="dark" onClick={() => setAsking("replace")}>
                  Replace a lost card
                </Button>
              ) : null}
            </>
          )}
        </PageHeader>
      </div>

      {replaced ? <NewCode replaced={replaced} /> : null}

      <Card
        aria-label="What is on it"
        className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5"
      >
        <div>
          <p className="text-mut text-xs font-bold tracking-[0.1em] uppercase">
            Left on the card
          </p>
          <p className="font-heading text-[28px] leading-[1.08] font-extrabold tracking-[-0.025em] tabular-nums">
            {money(card.balance)}
          </p>
        </div>
        <div className="text-right">
          <Chip tone={tone}>{words}</Chip>
          {card.replacedBy ? (
            <p className="mt-1">
              <Link
                href={adminHref(`/gift-cards/${card.replacedBy}`, locationId)}
                className={linkClass}
              >
                See the card that took its place
              </Link>
            </p>
          ) : null}
        </div>
      </Card>

      {told ? <Notice tone="ok" title={told} /> : null}
      {purchase ? (
        <Card
          aria-labelledby="bought"
          className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5"
        >
          <div className="min-w-0 flex-[1_1_320px]">
            <h2 id="bought" className="text-base font-bold">
              Bought on your website
            </h2>
            <p className="text-mut text-sm [overflow-wrap:anywhere]">
              {`${purchase.buyerName} (${purchase.buyerEmail}) paid for it. The code went to ${purchase.recipientEmail ?? "the same address"}.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {card.blocked ? null : (
              <Button onClick={() => setAsking("email")}>
                Email the code again
              </Button>
            )}
            {card.blocked || Number(returned) === 0 ? null : (
              <Button onClick={() => setAsking("refund")}>
                {`Refund ${money(returned)}`}
              </Button>
            )}
          </div>
        </Card>
      ) : null}

      <Card aria-labelledby="history" className="min-w-0">
        <CardHead id="history" title="What happened to it" />
        <DataTable
          label="What happened to the card"
          columns={columns}
          rows={detail.data?.data.entries}
          rowKey={(_, index) => String(index)}
          empty="Nothing yet."
        />
      </Card>

      {asking === "block" ? (
        <ConfirmDialog
          open
          title={card.blocked ? "Unblock this card?" : "Block this card?"}
          action={card.blocked ? "Unblock it" : "Block it"}
          busyAction="Saving…"
          variant={card.blocked ? "dark" : "danger"}
          busy={block.busy}
          fields={refused(block.problem)}
          onClose={close}
          onConfirm={() =>
            void block.save(async () => {
              await blockGiftCard(cardId, { blocked: !card.blocked });
              await refresh();
            })
          }
        >
          <p>
            {card.blocked
              ? `Whoever has its code can spend the ${money(card.balance)} on it again.`
              : `No till takes it while it is blocked. Its ${money(card.balance)} stay on it, and you can unblock it.`}
          </p>
        </ConfirmDialog>
      ) : null}
      {asking === "email" ? (
        <ConfirmDialog
          open
          title="Email the code again?"
          action="Send it"
          busyAction="Sending…"
          variant="dark"
          busy={online.busy}
          fields={refused(online.problem)}
          onClose={close}
          onConfirm={() =>
            void online.save(async () => {
              await emailGiftCardAgain(cardId);
              setTold(`The code is on its way to ${sentTo}`);
            })
          }
        >
          <p className="[overflow-wrap:anywhere]">{`It goes to ${sentTo}.`}</p>
        </ConfirmDialog>
      ) : null}
      {asking === "refund" ? (
        <ConfirmDialog
          open
          title={`Refund ${money(returned)}?`}
          action={`Refund ${money(returned)}`}
          busyAction="Refunding…"
          variant="danger"
          busy={online.busy}
          fields={refused(online.problem)}
          onClose={close}
          onConfirm={() =>
            void online.save(async () => {
              const { data } = await refundGiftCardPurchase(cardId);
              setTold(
                `${formatMoney(data)} is on its way back to ${purchase?.buyerName}`,
              );
              await refresh();
            })
          }
        >
          <p>
            {`It goes back to the card that ${purchase?.buyerName} paid with, and comes off this gift card at once.`}
          </p>
        </ConfirmDialog>
      ) : null}
      {asking === "replace" ? (
        <ReplaceDialog
          card={card}
          money={money}
          busy={replace.busy}
          problem={replace.problem}
          onClose={close}
          onConfirm={() =>
            void replace.save(async () => {
              const answer = await replaceGiftCard(cardId);
              setReplaced(answer.data);
              heading.current?.focus();
              await refresh();
            })
          }
        />
      ) : null}
    </PageMain>
  );
}

function ReplaceDialog({
  card,
  money,
  busy,
  problem,
  onClose,
  onConfirm,
}: {
  card: GiftCardResponse;
  money: (amount: string | undefined) => string;
  busy: boolean;
  problem: string | undefined;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open
      title="Replace this card?"
      action="Make the new card"
      busyAction="Making it…"
      variant="dark"
      busy={busy}
      fields={refused(problem)}
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p>
        {`The ${money(card.balance)} on it move to a new card with a new code. The old code stops working at once, and can’t come back.`}
      </p>
      <p>Check first that the card is this guest’s, such as by its receipt.</p>
    </ConfirmDialog>
  );
}

/** The new card's code. The backend shows it this once. */
function NewCode({ replaced }: { replaced: ReplacedGiftCardResponse }) {
  return (
    <Notice tone="ok" title="The new card is ready">
      <p>Give the guest this code now. It is not shown again.</p>
      <p className="flex flex-wrap items-center gap-3">
        <Mono className="text-lg font-bold">{replaced.code}</Mono>
        <CopyButton text={replaced.code ?? ""} label="Copy the code" />
      </p>
    </Notice>
  );
}

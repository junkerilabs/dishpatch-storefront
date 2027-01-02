"use client";

import { GripVerticalIcon, MoreHorizontalIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import type { CustomTenderRequest } from "@/api/generated/model";
import { Button, buttonClass } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Chip } from "@/components/admin/chip";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { Switch } from "@/components/admin/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { refused, useSave } from "../../menu/menu-dialogs";
import { move } from "../../menu/menu-rules";
import { useReorder } from "../../menu/use-reorder";
import {
  builtIn,
  changeTender,
  deliveryServices,
  fullProblem,
  nameMax,
  nameProblem,
  type Service,
  showService,
  tenderProblem,
} from "./tender-rules";
import { useTenders } from "./use-tenders";

/** Makes a change to the newest list and saves it. */
type Change = (
  edit: (tenders: CustomTenderRequest[]) => CustomTenderRequest[],
) => Promise<void>;

/**
 * The buttons on the till's pay screen: the delivery services that the
 * restaurant sells through, and its own ways to pay, such as a house gift
 * voucher (KAN-461). None of its own is ever deleted, because past orders name
 * it.
 */
export function WaysToPay({
  locationId,
  locationName,
}: {
  locationId: string;
  locationName: string;
}) {
  const {
    saved,
    loading,
    error,
    reload,
    change: save,
  } = useTenders(locationId);
  /** The one being named, or "new" for one being added. */
  const [naming, setNaming] = useState<CustomTenderRequest | "new">();
  /** For a change made straight from the page, which has no dialog. */
  const direct = useSave(() => {}, tenderProblem);

  if (error)
    return (
      <ProblemNotice
        title="The ways to pay could not be loaded"
        error={error}
        onRetry={() => void reload()}
      />
    );
  if (loading || !saved)
    return (
      <p role="status" className="text-mut">
        Loading the ways to pay…
      </p>
    );

  const { tenders, services } = saved;
  const change: Change = (edit) =>
    save((now) => ({ ...now, tenders: edit(now.tenders) }));
  const full = fullProblem(tenders);
  return (
    <div className="grid max-w-[1040px] gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div className="min-w-0">
          <h2 className="font-heading text-xl leading-[1.08] font-extrabold tracking-[-0.025em]">
            Ways to pay
          </h2>
          <p className="text-mut mt-1">{locationName}</p>
        </div>
        <Button
          variant="primary"
          disabled={full !== undefined}
          aria-describedby={full ? "tenders-full" : undefined}
          onClick={() => setNaming("new")}
        >
          <PlusIcon aria-hidden="true" className="size-[18px]" />
          Add a way to pay
        </Button>
      </div>
      {full ? (
        <p id="tenders-full" className="text-mut text-sm">
          {full}
        </p>
      ) : null}
      {refused(direct.problem)}

      {services ? (
        <DeliveryServices
          on={services}
          busy={direct.busy}
          onShow={(service, shown) =>
            void direct.save(() =>
              save((now) => showService(now, service, shown)),
            )
          }
        />
      ) : null}

      {tenders.length === 0 ? (
        <Notice tone="info" title="None of your own yet" quiet>
          <p>Add one for anything else, such as a house gift voucher.</p>
        </Notice>
      ) : (
        <TenderList
          tenders={tenders}
          busy={direct.busy}
          full={full !== undefined}
          save={(edit) => direct.save(() => change(edit))}
          onRename={setNaming}
        />
      )}

      <Card
        aria-labelledby="built-in-title"
        className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5"
      >
        <h3 id="built-in-title" className="text-[17px] font-bold">
          Always on the till
        </h3>
        <ul
          aria-label="Always on the till"
          className="m-0 flex list-none flex-wrap gap-2 p-0"
        >
          {[
            ...builtIn,
            // Tills have all three until the backend lets a restaurant choose.
            ...(services ? [] : deliveryServices.map(({ name }) => name)),
          ].map((name) => (
            <li key={name}>
              <Chip>{name}</Chip>
            </li>
          ))}
        </ul>
      </Card>

      {naming ? (
        <NameDialog
          tenders={tenders}
          tender={naming === "new" ? undefined : naming}
          change={change}
          onClose={() => setNaming(undefined)}
        />
      ) : null}
    </div>
  );
}

function DeliveryServices({
  on,
  busy,
  onShow,
}: {
  on: readonly Service[];
  busy: boolean;
  onShow: (service: Service, shown: boolean) => void;
}) {
  return (
    <Card aria-labelledby="services-title">
      <div className="px-5 pt-5 pb-2">
        <h3 id="services-title" className="text-[17px] font-bold">
          Delivery services
        </h3>
        <p className="text-mut text-sm">
          Switch on the ones you use, for orders your staff type in.
        </p>
      </div>
      <ul aria-labelledby="services-title" className="m-0 list-none p-0">
        {deliveryServices.map(({ id, name }) => {
          const shown = on.includes(id);
          return (
            <li
              key={id}
              className="border-line flex items-center justify-between gap-3 border-t px-5 py-2"
            >
              <b className="text-[17px]">{name}</b>
              <Switch
                label={`Show ${name} on the till`}
                checked={shown}
                disabled={busy}
                onClick={() => onShow(id, !shown)}
              />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function TenderList({
  tenders,
  busy,
  full,
  save,
  onRename,
}: {
  tenders: readonly CustomTenderRequest[];
  busy: boolean;
  /** No more can be shown. */
  full: boolean;
  save: Change;
  onRename: (tender: CustomTenderRequest) => void;
}) {
  const inOrder = (ids: readonly (string | undefined)[]) =>
    save((now) =>
      // One added by someone else meanwhile stays, after the rest.
      [...now].sort(
        (a, b) =>
          (ids.indexOf(a.id) + 1 || Number.POSITIVE_INFINITY) -
          (ids.indexOf(b.id) + 1 || Number.POSITIVE_INFINITY),
      ),
    );
  const reorder = useReorder({
    items: tenders,
    disabled: busy || tenders.length < 2,
    onSave: inOrder,
  });
  const ids = reorder.order.map(({ id }) => id);

  return (
    <Card aria-labelledby="tenders-title">
      <div className="px-5 pt-5 pb-2">
        <h3 id="tenders-title" className="text-[17px] font-bold">
          Your own
        </h3>
        <p className="text-mut text-sm">
          Staff write down that an order was paid this way. Nothing is charged.
        </p>
      </div>
      <p className="sr-only" role="status">
        {reorder.said}
      </p>
      <p id="tender-move-help" className="sr-only">
        Drag to move, or press the up and down arrow keys. The new order is
        saved by itself.
      </p>
      <ul
        ref={(node) => {
          reorder.container.current = node;
        }}
        aria-label="Your own ways to pay"
        className="m-0 list-none p-0"
      >
        {reorder.order.map((tender, index) => (
          <li
            key={tender.id}
            data-reorder-row=""
            className={`border-line flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-4 py-3 sm:px-5 ${reorder.dragging === tender.id ? "bg-soft" : ""}`}
          >
            <button
              type="button"
              aria-label={`Move ${tender.name}`}
              aria-describedby="tender-move-help"
              className="text-mut inline-flex h-11 w-8 flex-none cursor-grab touch-none items-center justify-center border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-30 [&_svg]:size-5"
              {...reorder.handle(tender)}
            >
              <GripVerticalIcon aria-hidden="true" />
            </button>
            <span className="min-w-0 flex-[1_1_180px]">
              <b className="block text-[17px] [overflow-wrap:anywhere]">
                {tender.name}
              </b>
              <span className="text-mut block text-sm">
                {tender.shown
                  ? "On the till"
                  : "Hidden. Past orders keep its name."}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <Switch
                label={`Show ${tender.name} on the till`}
                checked={tender.shown}
                disabled={busy || (full && !tender.shown)}
                onClick={() =>
                  void save((now) =>
                    changeTender(now, tender.id, { shown: !tender.shown }),
                  )
                }
              />
              <Button onClick={() => onRename(tender)}>
                <span>
                  Rename <span className="sr-only">{tender.name}</span>
                </span>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`More actions for ${tender.name}`}
                  className={buttonClass(
                    "outline",
                    false,
                    "size-11 flex-none p-0",
                  )}
                >
                  <MoreHorizontalIcon aria-hidden="true" className="size-5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-44">
                  {[
                    { label: "Move up", to: index - 1 },
                    { label: "Move down", to: index + 1 },
                  ].map(({ label, to }) => (
                    <DropdownMenuItem
                      key={label}
                      className="min-h-11 px-3"
                      disabled={busy || to < 0 || to >= ids.length}
                      onClick={() => void inOrder(move(ids, index, to))}
                    >
                      {label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Adds a way to pay, or renames one. */
function NameDialog({
  tenders,
  tender,
  change,
  onClose,
}: {
  tenders: readonly CustomTenderRequest[];
  /** The one to rename, or none to add one. */
  tender: CustomTenderRequest | undefined;
  change: Change;
  onClose: () => void;
}) {
  const [name, setName] = useState(tender?.name ?? "");
  const [nameError, setNameError] = useState<string>();
  const { busy, problem, save } = useSave(onClose, tenderProblem);
  return (
    <ConfirmDialog
      open
      title={tender ? `Rename ${tender.name}` : "Add a way to pay"}
      action={tender ? "Save name" : "Add it"}
      busyAction="Saving…"
      variant="dark"
      busy={busy}
      onClose={onClose}
      onConfirm={() => {
        const wrong = nameProblem(tenders, tender?.id, name);
        setNameError(wrong);
        if (wrong) return;
        const named = name.trim();
        void save(() =>
          change((now) =>
            tender
              ? changeTender(now, tender.id, { name: named })
              : [...now, { name: named, shown: true }],
          ),
        );
      }}
      fields={
        <>
          {refused(problem)}
          <Field
            label="Name on the button"
            hint={`Up to ${nameMax} letters`}
            error={nameError}
          >
            {(props) => (
              <Input
                {...props}
                value={name}
                maxLength={nameMax}
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
        </>
      }
    >
      <p>
        {tender
          ? "Orders already paid this way keep the old name."
          : "Such as a house gift voucher. The till has its button within a minute."}
      </p>
    </ConfirmDialog>
  );
}

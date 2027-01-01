"use client";

import { XIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import type { CommentWord, KitchenSetupRequest } from "@/api/generated/model";
import { Button } from "@/components/admin/button";
import { Card } from "@/components/admin/card";
import { Field, Input, Select } from "@/components/admin/field";
import { Notice } from "@/components/admin/notice";
import { colorOptions } from "../../kitchen-marks/mark-fields";
import {
  type CommentLook,
  type MarkColor,
  markColors,
  tidyWord,
  usualWords,
  wordMax,
  wordsMax,
} from "../../kitchen-marks/marks";
import { refused, useSave } from "../../menu/menu-dialogs";
import { useUnsavedChanges } from "../../use-unsaved-changes";
import { kitchenProblem } from "./kitchen-rules";

const lookOf = (setup: KitchenSetupRequest): CommentLook => ({
  commentColor: setup.commentColor,
  commentWords: setup.commentWords ?? [],
});

/** Which color the comments under a dish have on the kitchen's tickets. */
export function Comments({
  setup,
  change,
}: {
  setup: KitchenSetupRequest;
  change: (
    edit: (setup: KitchenSetupRequest) => KitchenSetupRequest,
  ) => Promise<void>;
}) {
  const [edited, setEdited] = useState<CommentLook>();
  const look = edited ?? lookOf(setup);
  const { commentWords: words } = look;
  const [typed, setTyped] = useState("");
  const [color, setColor] = useState<MarkColor>("RED");
  const [saved, setSaved] = useState(false);
  const { busy, problem, save } = useSave(() => {
    setEdited(undefined);
    setSaved(true);
  }, kitchenProblem);
  useUnsavedChanges(edited !== undefined);

  const edit = (part: Partial<CommentLook>) => {
    setSaved(false);
    setEdited({ ...look, ...part });
  };
  const word = tidyWord(typed);
  const taken = words.some((one) => one.word === word);
  function add(event: FormEvent) {
    event.preventDefault();
    if (!word || taken || words.length >= wordsMax) return;
    edit({ commentWords: [...words, { word, color }] });
    setTyped("");
  }
  const colorOf = (asked: string) => asked as CommentWord["color"];

  return (
    <Card aria-labelledby="comments-title" className="grid gap-3 p-4 sm:p-5">
      <div>
        <h3 id="comments-title" className="text-[17px] font-bold">
          Colors of comments
        </h3>
        <p className="text-mut text-sm">
          A comment is what a guest or your staff adds to a dish, such as Spicy
          or No onion. A word’s color wins over the dish’s own, and the dish’s
          over the one for all comments. A comment that speaks of an allergy
          always stays in its own yellow box.
        </p>
      </div>
      {refused(problem)}
      <Field label="All comments" className="w-[220px]">
        {(props) => (
          <Select
            {...props}
            value={look.commentColor ?? ""}
            onChange={({ target }) =>
              edit({
                commentColor: target.value ? colorOf(target.value) : undefined,
              })
            }
          >
            <option value="">Dark gray, as usual</option>
            {colorOptions.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid gap-1.5">
        <h4 className="text-[13px] font-bold">By word</h4>
        {words.length === 0 ? (
          <p className="text-mut text-sm">
            No words yet.{" "}
            <button
              type="button"
              className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-inherit underline underline-offset-[3px]"
              onClick={() => edit({ commentWords: usualWords })}
            >
              Add Mild, Medium, Spicy and Hot
            </button>
          </p>
        ) : (
          <ul
            aria-label="Words with a color"
            className="m-0 grid list-none p-0"
          >
            {words.map((one) => (
              <li
                key={one.word}
                className="border-line flex items-center gap-3 border-t py-1.5"
              >
                <b
                  className="w-[150px] min-w-0 truncate capitalize max-sm:w-0 max-sm:flex-1"
                  style={{ color: markColors[one.color].hex }}
                >
                  {one.word}
                </b>
                <Select
                  aria-label={`Color of ${one.word}`}
                  className="w-[150px]"
                  value={one.color}
                  onChange={({ target }) =>
                    edit({
                      commentWords: words.map((same) =>
                        same === one
                          ? { ...same, color: colorOf(target.value) }
                          : same,
                      ),
                    })
                  }
                >
                  {colorOptions.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
                <button
                  type="button"
                  aria-label={`Remove ${one.word}`}
                  className="hover:bg-soft inline-flex size-11 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent p-0 text-inherit"
                  onClick={() =>
                    edit({ commentWords: words.filter((same) => same !== one) })
                  }
                >
                  <XIcon aria-hidden="true" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={add} className="flex flex-wrap items-start gap-3 pt-1">
          <Input
            aria-label="Another word"
            className="w-[150px]"
            placeholder="Such as crispy"
            autoComplete="off"
            maxLength={wordMax}
            value={typed}
            onChange={({ target }) => setTyped(target.value)}
          />
          <Select
            aria-label="Its color"
            className="w-[150px]"
            value={color}
            onChange={({ target }) => setColor(colorOf(target.value))}
          >
            {colorOptions.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Button
            type="submit"
            disabled={!word || taken || words.length >= wordsMax}
          >
            Add word
          </Button>
        </form>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="dark"
          busy={busy}
          disabled={!edited}
          onClick={() =>
            void save(() => change((now) => ({ ...now, ...look })))
          }
        >
          {busy ? "Saving…" : "Save"}
          <span className="sr-only"> the colors of comments</span>
        </Button>
        {saved && !edited ? (
          <Notice tone="ok" className="py-2">
            <p>Saved. The kitchen’s screens follow it from now on.</p>
          </Notice>
        ) : null}
      </div>
    </Card>
  );
}

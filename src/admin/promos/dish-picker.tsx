"use client";

import { useId, useState } from "react";
import type { CategoryResponse, ItemResponse } from "@/api/generated/model";
import { Check, Input } from "@/components/admin/field";

const toggled = (list: string[], id: string, on: boolean) =>
  on ? [...new Set([...list, id])] : list.filter((entry) => entry !== id);

/** Chooses some items of the menu, and categories with all that is in them. */
export function DishPicker({
  label,
  categories,
  items,
  loading,
  itemIds,
  categoryIds,
  onChange,
  error,
}: {
  label: string;
  categories: CategoryResponse[];
  items: ItemResponse[];
  loading: boolean;
  itemIds: string[];
  categoryIds: string[];
  onChange: (next: { itemIds: string[]; categoryIds: string[] }) => void;
  error?: string;
}) {
  const id = useId();
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const has = (name: string | undefined) =>
    (name ?? "").toLowerCase().includes(wanted);
  const shown = categories
    .map((category) => ({
      category,
      dishes: items.filter(
        (item) =>
          item.categoryId === category.id &&
          (has(item.name) || has(category.name)),
      ),
    }))
    .filter(({ category, dishes }) => dishes.length > 0 || has(category.name));
  const chosen = itemIds.length + categoryIds.length;
  return (
    <fieldset
      aria-describedby={error ? `${id}-error` : undefined}
      className="m-0 grid min-w-0 gap-1.5 border-0 p-0"
    >
      <legend className="mb-1.5 p-0 text-[13px] font-bold">
        {label}
        {chosen > 0 ? (
          <span className="text-mut font-normal"> ({chosen} chosen)</span>
        ) : null}
      </legend>
      <Input
        type="search"
        aria-label="Search the menu"
        placeholder="Search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="border-line max-h-72 overflow-y-auto rounded-md border px-3 py-1">
        {loading ? (
          <p className="text-mut py-2 text-sm">Loading the menu…</p>
        ) : shown.length === 0 ? (
          <p className="text-mut py-2 text-sm">No items found.</p>
        ) : (
          shown.map(({ category, dishes }) => {
            const all = categoryIds.includes(category.id ?? "");
            return (
              <div key={category.id}>
                <Check
                  className="font-bold"
                  label={`All ${category.name}`}
                  checked={all}
                  onChange={(event) =>
                    onChange({
                      itemIds: event.target.checked
                        ? itemIds.filter(
                            (item) =>
                              items.find(({ id }) => id === item)
                                ?.categoryId !== category.id,
                          )
                        : itemIds,
                      categoryIds: toggled(
                        categoryIds,
                        category.id ?? "",
                        event.target.checked,
                      ),
                    })
                  }
                />
                <div className="flex flex-wrap gap-x-5 pl-7">
                  {dishes.map((item) => (
                    <Check
                      key={item.id}
                      label={item.name}
                      disabled={all}
                      checked={all || itemIds.includes(item.id ?? "")}
                      onChange={(event) =>
                        onChange({
                          itemIds: toggled(
                            itemIds,
                            item.id ?? "",
                            event.target.checked,
                          ),
                          categoryIds,
                        })
                      }
                    />
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-badtx text-[13px] font-semibold">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

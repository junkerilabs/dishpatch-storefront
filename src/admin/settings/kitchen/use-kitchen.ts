"use client";

import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { etagOf, ifMatch } from "@/api/etag";
import {
  changeKitchenSetup,
  getGetKitchenSetupQueryKey,
  type getKitchenSetup,
  useGetKitchenSetup,
} from "@/api/generated/endpoints/kitchen-setup-controller/kitchen-setup-controller";
import { useListMenuCategories } from "@/api/generated/endpoints/menu-category-controller/menu-category-controller";
import { getListMenuItemsQueryOptions } from "@/api/generated/endpoints/menu-item-controller/menu-item-controller";
import type { KitchenSetupRequest } from "@/api/generated/model";
import { active } from "../../menu/menu-rules";
import { kitchenMenu, setupOf } from "./kitchen-rules";

/** A location's stations and the menu they make, with the way to change them. */
export function useKitchen(locationId: string) {
  const queries = useQueryClient();
  const saved = useGetKitchenSetup(locationId);
  const shared = useListMenuCategories();
  const own = useListMenuCategories({ locationId });
  const categories = active([
    ...(shared.data?.data ?? []),
    ...(own.data?.data ?? []),
  ]);
  const items = useQueries({
    queries: categories.map((category) =>
      getListMenuItemsQueryOptions({ categoryId: category.id ?? "" }),
    ),
  });
  const reads = [saved, shared, own, ...items];
  const reload = () => Promise.all(reads.map((read) => read.refetch()));

  /**
   * Saves a change made to the newest setup read, one at a time: a second one
   * waits for the first and starts from its answer. When the backend refuses,
   * the kitchen and its menu are read again, so the next try starts from what
   * is there now.
   */
  const { mutateAsync: change } = useMutation({
    scope: { id: `kitchen-setup-${locationId}` },
    // Without a connection it fails and says so, and does not wait for one.
    networkMode: "always",
    mutationFn: async (
      edit: (setup: KitchenSetupRequest) => KitchenSetupRequest,
    ) => {
      const queryKey = getGetKitchenSetupQueryKey(locationId);
      const read =
        queries.getQueryData<Awaited<ReturnType<typeof getKitchenSetup>>>(
          queryKey,
        );
      try {
        const response = await changeKitchenSetup(
          locationId,
          edit(setupOf(read?.data ?? {})),
          ifMatch(etagOf(read)),
        );
        // A read that started before the save would bring the old setup back.
        await queries.cancelQueries({ queryKey });
        queries.setQueryData(queryKey, response);
      } catch (error) {
        await reload();
        throw error;
      }
    },
  });

  return {
    setup: saved.data ? setupOf(saved.data.data) : undefined,
    menu: kitchenMenu(
      categories,
      (category) => items[categories.indexOf(category)]?.data?.data ?? [],
      locationId,
    ),
    loading: reads.some((read) => read.isPending),
    error: reads.find((read) => read.isError)?.error,
    reload,
    change,
  };
}

"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { etagOf, ifMatch } from "@/api/etag";
import {
  changeCustomTenders,
  type getCustomTenders,
  getGetCustomTendersQueryKey,
  useGetCustomTenders,
} from "@/api/generated/endpoints/custom-tender-controller/custom-tender-controller";
import type { CustomTendersRequest } from "@/api/generated/model";
import { savedOf } from "./tender-rules";

/** What a location's tills take, with the way to change it. */
export function useTenders(locationId: string) {
  const queries = useQueryClient();
  const saved = useGetCustomTenders(locationId);

  /**
   * Saves a change made to the newest list read, one at a time: a second one
   * waits for the first and starts from its answer. When the backend refuses,
   * the list is read again, so the next try starts from what is there now.
   */
  const { mutateAsync: change } = useMutation({
    scope: { id: `custom-tenders-${locationId}` },
    // Without a connection it fails and says so, and does not wait for one.
    networkMode: "always",
    mutationFn: async (
      edit: (now: CustomTendersRequest) => CustomTendersRequest,
    ) => {
      const queryKey = getGetCustomTendersQueryKey(locationId);
      const read =
        queries.getQueryData<Awaited<ReturnType<typeof getCustomTenders>>>(
          queryKey,
        );
      try {
        const response = await changeCustomTenders(
          locationId,
          edit(savedOf(read?.data ?? {})),
          ifMatch(etagOf(read)),
        );
        // A read that started before the save would bring the old list back.
        await queries.cancelQueries({ queryKey });
        queries.setQueryData(queryKey, response);
      } catch (error) {
        await saved.refetch();
        throw error;
      }
    },
  });

  return {
    saved: saved.data ? savedOf(saved.data.data) : undefined,
    loading: saved.isPending,
    error: saved.error,
    reload: saved.refetch,
    change,
  };
}

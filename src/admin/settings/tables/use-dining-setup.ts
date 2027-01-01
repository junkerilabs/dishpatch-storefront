"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { etagOf, ifMatch } from "@/api/etag";
import {
  changeDiningSetup,
  type getDiningSetup,
  getGetDiningSetupQueryKey,
  useGetDiningSetup,
} from "@/api/generated/endpoints/dining-setup-controller/dining-setup-controller";
import type { DiningSetupRequest } from "@/api/generated/model";
import { setupOf } from "./table-rules";

export type ChangeSetup = (
  edit: (setup: DiningSetupRequest) => DiningSetupRequest,
) => Promise<void>;

/** A location's rooms, tables and courses, with the way to change them. */
export function useDiningSetup(locationId: string) {
  const queries = useQueryClient();
  const saved = useGetDiningSetup(locationId);

  /**
   * Saves a change made to the newest setup read, one at a time: a second one
   * waits for the first and starts from its answer. When the backend refuses,
   * the setup is read again, so the next try starts from what is there now.
   */
  const { mutateAsync } = useMutation({
    scope: { id: `dining-setup-${locationId}` },
    // Without a connection it fails and says so, and does not wait for one.
    networkMode: "always",
    mutationFn: async (
      edit: (setup: DiningSetupRequest) => DiningSetupRequest,
    ) => {
      const queryKey = getGetDiningSetupQueryKey(locationId);
      const read =
        queries.getQueryData<Awaited<ReturnType<typeof getDiningSetup>>>(
          queryKey,
        );
      try {
        const response = await changeDiningSetup(
          locationId,
          edit(setupOf(read?.data ?? {})),
          ifMatch(etagOf(read)),
        );
        // A read that started before the save would bring the old one back.
        await queries.cancelQueries({ queryKey });
        queries.setQueryData(queryKey, response);
      } catch (error) {
        await saved.refetch();
        throw error;
      }
    },
  });
  const change: ChangeSetup = mutateAsync;

  return {
    read: saved.data?.data,
    loading: saved.isPending,
    error: saved.error,
    reload: saved.refetch,
    change,
  };
}

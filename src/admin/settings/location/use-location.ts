"use client";

import { useQueryClient } from "@tanstack/react-query";
import { etagOf } from "@/api/etag";
import {
  getGetAdminLocationQueryKey,
  useGetAdminLocation,
} from "@/api/generated/endpoints/location-management-controller/location-management-controller";
import {
  getGetLocationQueryKey,
  getListLocationsQueryKey,
} from "@/api/generated/endpoints/public-location-controller/public-location-controller";
import type { Shared } from "./use-save";

/** One location as the admin reads it, with what a card needs to change it. */
export function useLocation(locationId: string) {
  const queries = useQueryClient();
  const admin = useGetAdminLocation(locationId);
  const shared: Shared = {
    etag: etagOf(admin.data),
    apply: (response) => {
      queries.setQueryData(getGetAdminLocationQueryKey(locationId), response);
      // The shell's "Open now" line and the guests' pages read these.
      void queries.invalidateQueries({
        queryKey: getListLocationsQueryKey().slice(0, 1),
      });
      void queries.invalidateQueries({
        queryKey: getGetLocationQueryKey(locationId),
      });
    },
    refresh: async () => {
      const answer = await admin.refetch();
      if (answer.error) throw answer.error;
    },
  };
  return { admin, place: admin.data?.data, shared };
}

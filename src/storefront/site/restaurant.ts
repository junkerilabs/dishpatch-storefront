import { connection } from "next/server";
import { cache } from "react";
import { getClientConfig } from "@/api/generated/endpoints/client-config-controller/client-config-controller";

/** The restaurant's name, brand colour, logo and links. Asked once a request. */
export const getRestaurant = cache(async () => {
  // Only on a real request: see getSiteConfig.
  await connection();
  return (await getClientConfig()).data;
});

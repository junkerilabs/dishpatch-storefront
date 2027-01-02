import "@/api/server";
import { appleAppLinks, linkFile } from "@/storefront/site/app-links";
import { getRestaurant } from "@/storefront/site/restaurant";

/** Which iPhone app may open this restaurant's links. Apple wants no extension. */
export async function GET() {
  return linkFile(appleAppLinks(await getRestaurant()));
}

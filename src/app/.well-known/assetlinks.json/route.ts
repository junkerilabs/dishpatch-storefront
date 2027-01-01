import "@/api/server";
import { androidAppLinks, linkFile } from "@/storefront/site/app-links";
import { getRestaurant } from "@/storefront/site/restaurant";

/** Which Android app may open this restaurant's links. */
export async function GET() {
  return linkFile(androidAppLinks(await getRestaurant()));
}

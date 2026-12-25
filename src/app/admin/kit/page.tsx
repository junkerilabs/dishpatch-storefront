import type { Metadata } from "next";
import { Kit } from "@/admin/kit";

export const metadata: Metadata = { title: "Admin components" };

/** Every base component in every state. For builders: see src/proxy.ts. */
export default function KitPage() {
  return <Kit />;
}

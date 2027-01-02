import type { Metadata } from "next";
import { Suspense } from "react";
import { NewLocation } from "@/admin/settings/location/new-location";

export const metadata: Metadata = { title: "Create location" };

export default function NewLocationPage() {
  return (
    <Suspense fallback={null}>
      <NewLocation />
    </Suspense>
  );
}

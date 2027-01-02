import type { Metadata } from "next";
import { FreshOnReturn } from "@/admin/fresh-on-return";
import { ItemEditor } from "@/admin/menu/item-editor";

export const metadata: Metadata = { title: "Create item" };

export default function NewItemPage() {
  return (
    <FreshOnReturn>
      <ItemEditor uploadOrigin={process.env.MEDIA_UPLOAD_ORIGIN ?? ""} />
    </FreshOnReturn>
  );
}
